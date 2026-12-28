// The player's car shoves traffic against the parapet of a flyover. Nobody ends up in the wall, and whoever is still
// fit to drive straightens up and goes on, also while the player is watching.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 640, height: 360 });
try {
  const { page, errors } = await openPage(context, '?capture&debug&intro=0&live=0&loc=marine-drive&q=low&mode=custom&hour=17.2&weather=clear&start=drive&car=Baleno&simSeed=7');
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  const results = await page.evaluate(async () => {
    const { world: W, traffic: T, car: c } = __game, out = [], S = 350;
    const path = T.paths.filter((p) => /Rajendra Nagar Flyover/.test(p.name || '')).sort((a, b) => b.len - a.len)[0], lane = T.paths.indexOf(path), at = path.sample(S, {});
    const step = async (n, keys) => { for (let i = 0; i < n; i++) { __step(1 / 60, keys, i % 8 === 0); if (i % 8 === 0) await new Promise((r) => setTimeout(r, 3)); } };
    const put = (s) => { const q = path.sample(s, {}); Object.assign(c, { x: q.x, z: q.z, y: q.y, yaw: q.yaw, vx: 0, vz: 0, speed: 0, rigid: null }); };
    put(S - 25); await step(60, ['Space']);
    for (const [type, speed] of [['bike', 4], ['bike', 9], ['auto', 4], ['hatch', 9]]) {
      const v = T.vehicles.filter((o) => o.type === type && !o.parked && !o.wreck && !o.rigid && o.active !== false).sort((a, b) => Math.hypot(b.x - c.x, b.z - c.z) - Math.hypot(a.x - c.x, a.z - c.z))[0];
      for (const o of T.vehicles) if (o !== v && !o.parked && o.lane === lane && Math.abs(o.s - S) < 70) T.hide(o);
      Object.assign(v, { active: true, lane, s: S, lat: 1, latOff: 0, latBase: 0, speed: 0, turnProgress: 0, stopT: 0, wreck: null, condition: null });
      T.place(v); v.yaw = v.pyaw; T.reindex(v);
      const yaw = at.yaw + .9;
      Object.assign(c, { x: v.x - Math.sin(yaw) * 3.4, z: v.z - Math.cos(yaw) * 3.4, y: at.y, yaw, rigid: null, condition: null, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, speed });
      let deep = 0, how = '';
      for (let i = 0; i < 240; i++) {
        __step(1 / 60, i < 200 ? ['KeyW'] : ['Space'], i % 8 === 0); if (i % 8 === 0) await new Promise((r) => setTimeout(r, 3));
        if (speed < 5 && c.speed > speed) { c.vx *= speed / c.speed; c.vz *= speed / c.speed; }
        for (const e of [-.4, 0, .4]) { const x = v.x + Math.sin(v.yaw) * e * v.dims.L, z = v.z + Math.cos(v.yaw) * e * v.dims.L, b = W.bounds(x, z, v.dims.W * .4, false, x, v.y); if (b && Math.hypot(b.x, b.z) > deep) { deep = Math.hypot(b.x, b.z); how = `t${(i / 60).toFixed(1)} ${v.wreck ? 'loose' : 'in lane'} yaw ${(v.yaw - at.yaw).toFixed(2)}`; } }
      }
      put(S - 22);
      const x = v.x, z = v.z; let wait = 0;
      while (wait < 60 && v.speed < 1.5 && Math.hypot(v.x - x, v.z - z) < 4) { await step(60, ['Space']); wait++; }
      out.push({ type, speed, deep: +deep.toFixed(2), how, wait }); T.hide(v);
    }
    return out;
  });
  for (const r of results) {
    console.log(`${r.type} shoved at ${r.speed} m/s: ${r.deep} m into the parapet's clearance (${r.how}), drives on after ${r.wait} s`);
    assert.ok(r.deep < .45, `${r.type} pushed ${r.deep} m into the wall`);
    // a rider who was thrown off has to come back, lift the bike and wait for the other one
    assert.ok(r.wait < (r.type === 'bike' ? 55 : 40), `${r.type} never drove on`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
