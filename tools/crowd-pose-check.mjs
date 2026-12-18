// Render the same crowd with cached poses and a forced world matrix refresh.
// A camera-only frame must reuse world matrices. A moving person must still animate.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context,
    '?capture&start=drive&at=hathwa-market&loc=marine-drive&q=balanced&simSeed=77&hour=15&live=0');
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  const result = await page.evaluate(async benchmark => {
    const THREE = await import('three');
    const { scene, camera, crowd, renderer } = window.__game;
    const target = new THREE.WebGLRenderTarget(960, 540);
    const pixels = new Uint8Array(960 * 540 * 4);
    const reference = new Uint8Array(pixels.length);
    const previous = new Map();
    let reused = 0, moving = 0, changedPixels = 0, traversals = 0;
    function render(buffer) {
      renderer.setRenderTarget(target);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 960, 540, buffer);
      renderer.setRenderTarget(null);
    }
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 12; j++) window.__step(1 / 60, ['KeyW'], false);
      render(reference);
      const roots = new Map();
      for (const { av } of crowd.pool.active) {
        if (!av.root.visible) continue;
        roots.set(av.root, av.root.updateMatrixWorld);
        av.root.updateMatrixWorld = function(force) {
          traversals++;
          roots.get(this).call(this, force);
        };
        const skeletons = new Set(av.meshes.map(m => m.skeleton).filter(Boolean));
        for (const sk of skeletons) {
          if (!sk.boneTexture) continue;
          const old = previous.get(sk);
          if (old && old.some((v, k) => v !== sk.boneMatrices[k])) moving++;
          previous.set(sk, sk.boneMatrices.slice());
        }
      }
      render(pixels);
      for (const [root, update] of roots) {
        root.updateMatrixWorld = update;
        root.updateMatrixWorld(true);
        reused++;
      }
      render(reference);
      for (let j = 0; j < pixels.length; j += 4) {
        if (pixels[j] !== reference[j] || pixels[j+1] !== reference[j+1] || pixels[j+2] !== reference[j+2]) changedPixels++;
      }
    }
    // Optional paired experiment. Exclude warmup, alternate order and fence
    // both batches via one pixel readback. Report separately from live FPS.
    const savings = [];
    if (benchmark) {
      const draw = () => {
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
      };
      const fence = () => renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixels);
      for (let i = 0; i < 84; i++) {
        for (let j = 0; j < 6; j++) window.__step(1 / 60, ['KeyW'], false);
        renderer.setRenderTarget(target);
        draw();
        const active = [...crowd.pool.active].map(p => p.av).filter(a => a.root.visible && !a.frozen);
        const times = [];
        for (const cached of (i % 2 ? [1, 0] : [0, 1])) {
          for (const { root } of active) root.userData.poolPose = root.userData.restingPose = Boolean(cached);
          draw();
          fence();
          const start = performance.now();
          for (let j = 0; j < 3; j++) draw();
          fence();
          times[cached] = (performance.now() - start) / 3;
        }
        for (const { root } of active) root.userData.poolPose = root.userData.restingPose = true;
        renderer.setRenderTarget(null);
        if (i >= 4) savings.push(times[0] - times[1]);
      }
    }
    target.dispose();
    const result = { reused, moving, traversals, changedPixels };
    if (benchmark) {
      savings.sort((a, b) => a - b);
      result.medianSavedMs = (savings[39] + savings[40]) / 2;
      result.fasterPairs = savings.filter(v => v > 0).length;
    }
    return result;
  }, process.argv.includes('--benchmark'));
  console.log(result);
  assert.deepEqual(errors, []);
  assert.ok(result.reused > 0 && result.moving > 0);
  assert.equal(result.traversals, 0);
  assert.equal(result.changedPixels, 0);
} finally {
  await browser.close();
}
