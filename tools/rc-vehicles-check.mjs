// Every new Indian car, taken from the garage in the running game: sits on its wheels, accelerates and tops out
// near its real figures, turns its wheels and steering, lights up at night, dents in a crash, and lets its driver
// out and in by the front door. Every other garage id must swap in and stand on its wheels.
// node tools/rc-vehicles-check.mjs [new|rest|id,id...] [--shots=dir]
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';
import { garageIds } from '../src/vehicles/catalog.js';

// seconds to 60 km/h and listed top speed: [least, most]; on the open road all but the Ace run on past it (OPEN in vehicle-specs.js)
const NEW = {
  M800: [[4.5, 8], [118, 136]], Omni: [[5.5, 9.5], [96, 114]], Eeco: [[3.8, 7], [130, 150]],
  Nano: [[4.5, 8.5], [95, 112]], Ambassador: [[4, 7.5], [125, 146]], AmbyTaxi: [[5.5, 10], [104, 122]],
  City: [[3.2, 6], [178, 200]], Ace: [[15, 40], [58, 72]],
};
const arg = process.argv[2]?.startsWith('--') ? 'new' : process.argv[2] || 'new';
const list = arg === 'new' ? Object.keys(NEW) : arg === 'rest' ? garageIds.filter((id) => !NEW[id]) : arg.split(',');
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shots) fs.mkdirSync(shots, { recursive: true });
const failures = [];
const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context, '?capture&debug&intro=0&mode=custom&weather=clear&q=balanced&loc=marine-drive&start=drive&hour=20&simSeed=5&traffic=0');
  await page.waitForFunction(() => window.__step, null, { timeout: 150000 });
  await page.addStyleTag({ content: '#hud,#hpBar,#help{display:none!important}' });
  await page.evaluate(() => {
    const g = __game;
    g.career.continueWorld();
    const home = { x: g.car.x, y: g.car.y, z: g.car.z, yaw: g.car.yaw };
    const run = (n, keys, until) => {
      for (let i = 0; i < n; i++) { __step(1 / 60, keys, false); if (until?.()) return i / 60; }
      return -1;
    };
    window.__place = () => { Object.assign(g.car, { x: home.x, y: home.y, z: home.z }, { yaw: home.yaw, vx: 0, vz: 0, speed: 0, vf: 0, yawRate: 0, rigid: null }); };
    window.__take = async (id) => {
      const assets = await import('/src/core/assets.js');
      await assets.loadHi(id);
      if (home.used) __place();
      home.used = true;
      if (!g.career.open) g.career.toggle();
      const button = document.querySelector(`#career [data-do="ride-${id}"]`);
      if (!button) throw Error('no garage card for ' + id);
      button.click();
      if (g.career.open) g.career.toggle();
      const v = g.car;
      __place();
      run(50, []);
      __step(1 / 60, [], true);
      v.group.updateMatrixWorld(true);
      const at = v.group.position.clone(), gaps = v.wheels.map((w) => {
        w.pivot.getWorldPosition(at);
        return at.y - w.r - g.world.driveSurfaceAt(at.x, at.z, v.y + 1);
      });
      return { variant: v.variant, wheels: v.wheels.length, gaps, lamp: v.headMat?.emissiveIntensity || 0, tail: v.tailMat?.emissiveIntensity || 0, doors: v.doors.size, wheel: !!v.steerWheel };
    };
    // the drive runs on an endless flat road, the crash and the doors on the real one
    window.__drive = () => {
      const v = g.car, flat = { driveSurfaceAt: () => 0, heightAt: () => 0, near: () => [], bounds: () => null }, traffic = { near: () => [] };
      const go = (n, input, until) => { for (let i = 0; i < n; i++) { v.update(1 / 60, input, flat, traffic, [v], 0); if (until?.(i / 60)) return; } };
      Object.assign(v, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, yawRate: 0, rigid: null });
      const out = { t60: 0, t100: 0 }, spin = v.wheels.map((w) => w.mesh.rotation.x);
      go(6000, { up: 1, down: 0, steer: 0 }, (t) => {
        const kmh = v.vz * 3.6;
        if (!out.t60 && kmh >= 60) out.t60 = t;
        if (!out.t100 && kmh >= 100) out.t100 = t;
      });
      out.top = v.vz * 3.6;
      out.drift = Math.abs(v.x) / v.z;
      go(1, { up: 1, down: 0, steer: 0 });
      out.spun = v.wheels.every((w, i) => w.mesh.rotation.x !== spin[i] && Math.abs(w.angularSpeed * w.r - v.vz) < 1.5);
      go(900, { up: 0, down: 1, steer: 0 }, () => v.vz < 12);
      go(45, { up: 0, down: 0, steer: 1 });
      out.steer = Math.abs(v.wheels.find((w) => w.front).pivot.rotation.y);
      out.turned = Math.abs(v.yaw);
      out.rim = Math.abs(v.steerWheel?.rotation.z || 0);
      out.upright = v.group.position.y < 1;
      __place();
      run(30, []);
      return out;
    };
    window.__crash = async () => {
      const v = g.car, before = [];
      v.model.traverse((o) => { if (o.isMesh && !/^wheel/.test(o.name)) before.push([o, o.geometry.attributes.position.array.slice()]); });
      // 54 km/h into a square concrete block, three quarters of the nose on it
      const wall = { x: v.dims.W * .25 + 2, z: 14, c: 1, s: 0, hw: 2, hl: 1, bottom: 0, top: 2 };
      const world = { driveSurfaceAt: () => 0, heightAt: () => 0, near: () => [wall], bounds: () => null };
      Object.assign(v, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 15, yawRate: 0, rigid: null });
      for (let i = 0; i < 90; i++) v.update(1 / 60, { up: 0, down: 0, steer: 0 }, world, { near: () => [] }, [v], 0);
      const at = +v.z.toFixed(1);
      __place();
      for (let i = 0; i < 40; i++) { __step(1 / 60, [], true); await new Promise(requestAnimationFrame); }
      let moved = 0, deepest = 0;
      for (const [mesh, old] of before) {
        const now = mesh.geometry.attributes.position.array;
        if (now.length !== old.length) continue;
        for (let i = 0; i < now.length; i += 3) {
          const d = Math.hypot(now[i] - old[i], now[i + 1] - old[i + 1], now[i + 2] - old[i + 2]);
          if (d > .01) moved++;
          deepest = Math.max(deepest, d);
        }
      }
      return { at, hits: v.panelHits?.length || 0, moved, deepest: +deepest.toFixed(3), finite: Number.isFinite(v.x + v.y + v.z) };
    };
    window.__doors = () => {
      const v = g.car;
      __place();
      run(20, []);
      let swing = 0;
      const watch = (mode) => () => { for (const d of v.doors.values()) swing = Math.max(swing, d.angle); return g.mode === mode; };
      __press('KeyF');
      const out = run(900, [], watch('foot'));
      run(60, []);
      __press('KeyF');
      const back = run(1200, [], watch('car'));
      return { out, back, swing: +swing.toFixed(2), same: g.car === v };
    };
    window.__view = async (azimuth, high = 0) => {
      const v = g.car, L = v.dims.L, H = v.dims.H, s = Math.sin(v.yaw + azimuth), c = Math.cos(v.yaw + azimuth), d = L * .62 + 1.9;
      window.__camHold = (cam) => {
        cam.position.set(v.x + s * d * .8 + c * d * .72, v.y + (high || H * .6 + .2), v.z + c * d * .8 - s * d * .72);
        cam.lookAt(v.x, v.y + H * .42, v.z); cam.fov = 42; cam.updateProjectionMatrix();
      };
      for (let i = 0; i < 6; i++) { __step(1 / 30, [], true); await new Promise(requestAnimationFrame); }
    };
  });
  const shoot = async (name, az) => {
    if (!shots) return;
    await page.evaluate((az) => __view(az), az);
    await page.screenshot({ path: `${shots}/${name}.png` });
    await page.evaluate(() => { window.__camHold = null; });
  };
  for (const id of list) {
    const expect = (ok, what) => { if (!ok) { failures.push(id + ': ' + what); console.log('FAIL', id, what); } };
    const at = await page.evaluate((id) => __take(id), id);
    expect(at.variant === id, 'garage gave ' + at.variant);
    expect(at.wheels >= 2 && at.gaps.every((g) => Math.abs(g) < .06), 'wheels off the road ' + at.gaps.map((g) => g.toFixed(3)));
    await shoot(id + '_front', 0);
    if (!NEW[id]) { console.log('ok', id); continue; }
    await shoot(id + '_rear', 2.2);
    expect(at.lamp > 1 && at.tail > .3, `lamps ${at.lamp.toFixed(2)} ${at.tail.toFixed(2)}`);
    expect(at.doors === 2, 'front doors ' + at.doors);
    const d = await page.evaluate(() => __drive()), [t60, top] = NEW[id];
    expect(d.t60 >= t60[0] && d.t60 <= t60[1], '0-60 in ' + d.t60.toFixed(1));
    const open = id === 'Ace' ? 1 : 1.2;
    expect(d.top >= top[0] * open && d.top <= top[1] * open, 'top speed ' + d.top.toFixed(0));
    expect(d.drift < .01, 'pulls to one side');
    expect(d.spun, 'wheels do not roll with the road');
    expect(d.steer > .02 && d.turned > .05 && d.rim > .1, `steering ${d.steer.toFixed(2)} ${d.turned.toFixed(2)} ${d.rim.toFixed(2)}`);
    const door = await page.evaluate(() => __doors());
    expect(door.out > 0 && door.back > 0 && door.swing > .8 && door.same, 'driver out and in ' + JSON.stringify(door));
    const c = await page.evaluate(() => __crash());
    expect(c.hits > 0 && c.moved > 20 && c.deepest > .03 && c.deepest < 1 && c.finite, 'dents ' + JSON.stringify(c));
    await shoot(id + '_crash', 0);
    console.log('ran', id, `0-60 ${d.t60.toFixed(1)}s 0-100 ${d.t100 ? d.t100.toFixed(1) + 's' : '-'} top ${d.top.toFixed(0)}`, JSON.stringify(door), JSON.stringify(c));
  }
  if (errors.length) failures.push(...errors.slice(0, 5));
} finally {
  await browser.close();
}
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log('PASS', list.length, 'vehicles');
