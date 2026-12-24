// Regression checks for the city-wide player bugs found in the release-candidate QA pass. Movement and entry
// use real browser key events. --base=dir runs the same checks against another copy of src/.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, openPage } from './headless.mjs';
import { installMonitor } from './rc-gameplay-monitor.mjs';

const base = process.argv.find((a) => a.startsWith('--base='))?.slice(7);
const { browser, context } = await launch({ width: 960, height: 540 });
const failures = [];
try {
  const { page, errors } = await openPage(context, '?capture&start=drive&loc=marine-drive&q=low&traffic=0&simSeed=1&mode=custom&hour=11&weather=clear&intro=0',
    base ? { sourceRoot: path.resolve(base) } : {});
  await page.waitForFunction(() => window.__advance && window.__game, null, { timeout: 300000 });
  await page.evaluate(installMonitor);
  await page.evaluate(() => {
    const { g } = __rc, { world } = g;
    // Put the player somewhere and wait until its streets, walls and props are loaded.
    __rc.visit = async (mode, x, z, yaw = 0) => {
      __rc.setMode(mode);
      const y = world.heightAt(x, z), actor = mode === 'car' ? g.car : g.walker;
      if (mode === 'car') __rc.poseCar({ x, z, y, yaw }); else __rc.poseWalker(x, z, y, yaw);
      const end = performance.now() + 30000;
      for (let ready = 0; ready < 12;) {
        if (performance.now() > end) throw Error(`streets at ${x},${z} did not load`);
        g.frame(1 / 60);
        await new Promise((done) => setTimeout(done, 25));
        ready = world.streetTiles.coreReady(g.camera.position, actor) ? ready + 1 : 0;
      }
    };
    __rc.settle = (limit) => {
      let i = 0;
      while (i < limit && (i < 3 || g.jack)) { __rc.run(1); i++; }
      return { mode: g.mode, toast: document.getElementById('toast').textContent };
    };
  });
  const check = async (name, fn) => {
    try { await fn(); console.log('PASS ', name); }
    catch (error) { failures.push(name); console.log('FAIL ', name, '\n     ', error.message.split('\n').slice(0, 3).join(' ')); }
  };
  // Hold W from (x, z) along yaw; returns the closest approach to a point and where the walk ended.
  const walk = async (x, z, yaw, seconds, target) => {
    await page.evaluate((a) => __rc.visit('foot', ...a), [x, z, yaw]);
    await page.keyboard.down('KeyW');
    const r = await page.evaluate(([ticks, t]) => {
      const { walker } = __rc.g;
      let near = Infinity;
      for (let i = 0; i < ticks; i++) { __rc.run(1); near = Math.min(near, Math.hypot(walker.x - t[0], walker.z - t[1])); }
      return { near, x: walker.x, z: walker.z };
    }, [seconds * 60, target]);
    await page.keyboard.up('KeyW');
    return r;
  };

  await check('small cars can be entered on a cross slope', async () => {
    for (const name of ['Baleno', 'Alto', 'EV_01', 'Luxury_01']) {
      await page.evaluate(async (n) => {
        const { g } = __rc, home = g.car, x = 3661.1, z = -3766.6;
        await __rc.visit('foot', x + 6, z + 6);
        // The car entered in the previous round still stands here.
        __rc.poseCar(g.world.spawn(new URLSearchParams('s=2600')));
        for (const v of g.parked.slice()) if (v !== home) { v.dispose(); g.parked.splice(g.parked.indexOf(v), 1); }
        const v = __rc.addVehicle(__rc.fleet.find((f) => f.name === n), { x, z, y: g.world.heightAt(x, z), yaw: -.73 });
        __rc.run(90);
        __rc.footBeside(v, -Math.PI / 2, .6);
        __rc.run(20);
      }, name);
      await page.keyboard.press('KeyF');
      const r = await page.evaluate(() => __rc.settle(900));
      assert.equal(r.mode, 'car', `${name}: ${r.toast}`);
    }
  });

  await check('flyover piers are solid', async () => {
    for (const [x, z, yaw] of [[-184.6, 2623, .35], [-1953.8, 2683.2, 1.2]]) {
      const r = await walk(x - 4 * Math.sin(yaw), z - 4 * Math.cos(yaw), yaw, 4, [x, z]);
      assert.ok(r.near > .8 && r.near < 2.5, `walker came within ${r.near.toFixed(2)} m of the pier centre at ${x},${z}`);
    }
  });

  await check('a wanted player beside the road is arrested or lost, never stared at', async () => {
    for (const [name, x, z, arrested] of [['Boring Road', -464, -2537, true], ['Kankarbagh field', -1953.8, 2690, false]]) {
      const r = await page.evaluate(async ([px, pz]) => {
        const { g } = __rc;
        g.police.clear();
        await __rc.visit('foot', px, pz);
        __rc.run(30);
        g.police.report('patrol', 3);
        let i = 0;
        while (i < 6000 && !g.police.detained && g.police.level) { __rc.run(1); i++; }
        const out = { detained: g.police.detained, level: g.police.level, seconds: Math.round(i / 60) };
        for (let k = 0; k < 1200 && g.police.detained; k++) __rc.run(1);
        g.police.clear();
        return out;
      }, [x, z]);
      assert.ok(arrested ? r.detained : r.detained || !r.level, `${name}: level ${r.level} after ${r.seconds} s`);
    }
  });

  await check('map key hints stay clear of the other panels', async () => {
    for (const [width, height] of [[760, 540], [960, 540], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const hit = await page.evaluate(() => {
        const { fullmap } = __rc.g;
        if (!fullmap.open) fullmap.toggle();
        const box = (s) => document.querySelector('#fmap ' + s).getBoundingClientRect(), a = box('.fm-keys');
        if (!a.width) return 'hidden';
        return ['.fm-head', '.fm-close', '.fm-compass'].filter((s) => {
          const b = box(s);
          return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        }).join(' ');
      });
      assert.equal(hit, '', `${width}x${height}`);
    }
    await page.evaluate(() => __rc.g.fullmap.toggle());
  });

  await check('no page or console errors', () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
}
console.log(failures.length ? `${failures.length} failed` : 'all passed');
if (failures.length) process.exitCode = 1;
