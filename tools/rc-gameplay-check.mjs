// Regression checks for the walking, entry and keyboard bugs found by rc-gameplay-fuzz.mjs. Every key is a
// real browser key event. --base=dir runs the same checks against another copy of src/.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, openPage } from './headless.mjs';
import { installMonitor } from './rc-gameplay-monitor.mjs';

const base = process.argv.find((a) => a.startsWith('--base='))?.slice(7);
const { browser, context } = await launch({ width: 640, height: 360 });
const failures = [];
try {
  const { page, errors } = await openPage(context, '?capture&start=drive&loc=marine-drive&q=low&traffic=0&simSeed=1&mode=custom&hour=15&intro=0',
    base ? { sourceRoot: path.resolve(base) } : {});
  await page.waitForFunction(() => window.__advance && window.__game, null, { timeout: 300000 });
  await page.evaluate(installMonitor);
  await page.evaluate(() => {
    const { g } = __rc, home = g.car;
    // One vehicle alone on an open stretch, the player on foot.
    __rc.stage = (name) => {
      __rc.setMode('foot');
      g.interactions.complete(home, false); g.interactions.complete(home, true);
      const pose = g.world.spawn(new URLSearchParams('s=2600'));
      __rc.poseCar({ ...pose, x: pose.x + 60 * Math.sin(pose.yaw), z: pose.z + 60 * Math.cos(pose.yaw) });
      for (const v of g.parked.slice()) if (v !== home) { v.dispose(); g.parked.splice(g.parked.indexOf(v), 1); }
      const v = __rc.vehicle = __rc.addVehicle(__rc.fleet.find((f) => f.name === name), pose);
      __rc.footBeside(v, 0, 2);
      __rc.run(30);
      return v;
    };
    __rc.toast = () => document.getElementById('toast').textContent;
    __rc.settle = (limit) => {
      let i = 0;
      while (i < limit && (i === 0 || g.jack)) { __rc.run(1); i++; }
      return { mode: g.mode, ticks: i, own: g.car === __rc.vehicle, toast: __rc.toast() };
    };
  });
  const check = async (name, fn) => {
    try { await fn(); console.log('PASS ', name); }
    catch (error) { failures.push(name); console.log('FAIL ', name, '\n     ', error.message.split('\n').slice(0, 3).join(' ')); }
  };

  await check('long vehicles can be entered from the far side', async () => {
    for (const [name, angle] of [['Bus', 1.35], ['Bus', 2.4], ['Truck', 1.9], ['Truck', 2.4]]) {
      assert.ok(await page.evaluate(([n, a]) => __rc.footBeside(__rc.stage(n), a, .6), [name, angle]));
      await page.keyboard.press('KeyF');
      const r = await page.evaluate(() => __rc.settle(1500));
      assert.equal(r.mode, 'car', `${name} from ${angle}: ${r.toast}`);
      await page.keyboard.press('KeyF');
      assert.equal((await page.evaluate(() => __rc.settle(600))).mode, 'foot', name + ' exit');
    }
  });

  await check('a blocked walk to the door still gives up', async () => {
    await page.evaluate(() => { const v = __rc.stage('Bus'); __rc.footBeside(v, 1.6, .6); });
    await page.keyboard.press('KeyF');
    const r = await page.evaluate(() => {
      const { walker } = __rc.g;
      __rc.run(40);
      const { x, z } = walker;
      let i = 0;
      for (; i < 600 && __rc.g.jack; i++) { __rc.run(1); walker.x = x; walker.z = z; }
      return { ticks: i, active: !!__rc.g.jack, toast: __rc.toast() };
    });
    assert.ok(!r.active && r.ticks < 300, JSON.stringify(r));
    assert.equal(r.toast, 'Path to vehicle blocked');
  });

  await check('door handles are reached from a slightly offset start', async () => {
    for (const [name, x, z] of [['Alto', .08, 0], ['EV_01', .06, .06], ['Alto', -.02, .09]]) {
      await page.evaluate(([n, ox, oz]) => {
        const v = __rc.stage(n), side = -1, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
        __rc.footBeside(v, -Math.PI / 2, .6);
        const { stand } = __rc.g.interactions.access(v, side, true, v), lx = stand.x + ox * side, lz = stand.z + oz;
        __rc.poseWalker(v.x + lx * c + lz * s, v.z - lx * s + lz * c, v.y, v.yaw - side * Math.PI * .49);
        __rc.run(1);
      }, [name, x, z]);
      await page.keyboard.press('KeyF');
      const r = await page.evaluate(() => __rc.settle(600));
      assert.equal(r.mode, 'car', `${name} offset ${x},${z}: ${r.toast}`);
    }
  });

  await check('an overturned vehicle says so instead of offering its door', async () => {
    const r = await page.evaluate(() => {
      const v = __rc.stage('Fortuner'), b = v.rigid;
      b.q.premultiply(b.q.clone().setFromAxisAngle(b.omega.clone().set(Math.sin(v.yaw), 0, Math.cos(v.yaw)), Math.PI));
      v.y += 1;
      __rc.run(150);
      __rc.footBeside(v, -Math.PI / 2, .6);
      __rc.run(3);
      return { up: v.rigid.up, prompt: document.getElementById('prompt').textContent };
    });
    assert.ok(r.up < 0, 'fixture not on its roof');
    assert.match(r.prompt, /^Overturned/);
    await page.keyboard.press('KeyF');
    await page.evaluate(() => __rc.run(2));
    assert.deepEqual(await page.evaluate(() => [!!__rc.g.jack, __rc.toast()]), [false, 'Vehicle is overturned']);
  });

  await check('the knock-out message survives an unfinished entry', async () => {
    await page.evaluate(() => { __rc.footBeside(__rc.stage('Fortuner'), -Math.PI / 2, .6); });
    await page.keyboard.press('KeyF');
    const r = await page.evaluate(() => {
      const { g } = __rc;
      for (let i = 0; i < 500 && g.jack?.phase !== 'transfer'; i++) __rc.run(1);
      const reached = g.jack?.phase;
      __rc.hurt();
      __rc.run(20);
      const toast = __rc.toast();
      for (let i = 0; i < 420; i++) __rc.run(1);
      return { reached, toast, active: !!g.jack, hp: g.hp };
    });
    assert.deepEqual([r.reached, r.toast, r.active, r.hp > 90], ['transfer', 'Unconscious', false, true], JSON.stringify(r));
  });

  await check('crouch and jog keys do not trigger browser shortcuts', async () => {
    await page.evaluate(() => { __rc.setMode('foot'); window.prevented = []; addEventListener('keydown', (e) => prevented.push([e.code, e.defaultPrevented])); });
    for (const combo of ['Control+KeyS', 'Control+KeyD', 'Control+KeyE', 'Alt+KeyD', 'Control+KeyR']) await page.keyboard.press(combo);
    const seen = Object.fromEntries(await page.evaluate(() => prevented));
    // Reload stays available: R does nothing on foot.
    assert.deepEqual(seen, { ControlLeft: true, KeyS: true, KeyD: true, KeyE: true, AltLeft: true, KeyR: false });
  });

  await check('closing the tab while crouch-walking asks first', async () => {
    const asks = async () => {
      let asked = false;
      const answer = async (dialog) => { asked ||= dialog.type() === 'beforeunload'; await dialog.dismiss(); };
      page.on('dialog', answer);
      await page.close({ runBeforeUnload: true });
      await new Promise((resolve) => { setTimeout(resolve, 1500); });
      page.off('dialog', answer);
      return asked;
    };
    await page.keyboard.down('ControlLeft');
    await page.keyboard.down('KeyW');
    assert.equal(await asks(), true, 'no question with Ctrl+W held');
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ControlLeft');
    assert.equal(await page.evaluate(() => { __rc.run(30); return __rc.g.walker.speed; }), 0, 'keys stuck after the question');
  });

  const report = await page.evaluate(() => __rc.report());
  if (Object.keys(report.seen).some((id) => /nonfinite|sky|underground|leak|softlock/.test(id))) failures.push('invariants ' + JSON.stringify(report.failures));
  if (errors.length) failures.push('page errors ' + errors.join(' | '));
} finally {
  await browser.close();
}
if (failures.length) { console.error('gameplay check failed:', failures.join('; ')); process.exitCode = 1; }
else console.log('gameplay check passed');
