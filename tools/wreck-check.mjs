// Overturned vehicles: node tools/wreck-check.mjs [Swift,Fortuner,…]
// On the side: it can be rocked back onto its wheels, and it neither rights itself nor burns when left alone.
// On the roof: it leaks and burns after a short while. Getting out: from every attitude the driver ends up standing
// clear of the wreck, and no part of the body passes below the road on the way.
import { launch, openPage } from './headless.mjs';
const cars = (process.argv[2] || 'Swift,Fortuner').split(','), bad = [];
const { browser, context } = await launch({ width: 480, height: 300 });
const check = (ok, text) => { console.log(ok ? 'ok   ' : 'FAIL ', text); if (!ok) bad.push(text); };
try {
  await Promise.all(cars.map(async (model) => {
    const { page, errors } = await openPage(context, `index.html?capture&debug&intro=0&mode=custom&weather=clear&q=low&hour=15&live=0&loc=marine-drive&start=drive&car=${model}&traffic=0&simSeed=7`);
    await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 120000 });
    const r = await page.evaluate(async () => {
      const g = __game, THREE = await import('three'), out = { exit: {} };
      const home = [g.car.x, g.car.z, g.car.yaw];
      const step = async (n, keys = []) => { for (let i = 0; i < n; i++) { __step(1 / 60, keys, false); if (i % 60 === 59) await new Promise((r) => setTimeout(r)); } };
      const lay = async (way) => {
        const c = g.car; Object.assign(c, { x: home[0], z: home[1], yaw: home[2], vx: 0, vz: 0, rigid: null, condition: null }); c.y = g.world.heightAt(c.x, c.z, 1e3 > c.y ? c.y : 0);
        await step(20);
        const a = { left: Math.PI / 2, right: -Math.PI / 2, roof: Math.PI }[way];
        c.rigid.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -a)); c.y += way === 'roof' ? 1 : .75;
        c.vx = c.vz = 0; c.rigid.vy = 0; c.rigid.momentum.set(0, 0, 0); c.rigid.lastY = c.y; c.rigid.level = c.rigid.floor;
        await step(100); return c;
      };
      let c = await lay('left'); out.side = +c.rigid.up.toFixed(2); await step(360); out.sideLater = +c.rigid.up.toFixed(2); out.sideHealth = c.condition?.health ?? 100;
      for (const way of ['left', 'right']) {
        out['rock_' + way] = null;
        for (const key of ['KeyA', 'KeyD']) { c = await lay(way); for (let i = 0; i < 24; i++) { await step(20, [key]); if (c.rigid.up > .9) { out['rock_' + way] = Math.min(out['rock_' + way] ?? 99, (i + 1) / 3); break; } } }
      }
      c = await lay('roof'); let t = 0; while (t < 14 && !(c.condition?.burnUntil)) { await step(6); t += .1; } out.fire = +t.toFixed(1);
      for (const way of ['left', 'right', 'roof']) {
        c = await lay(way); __press('KeyF'); let low = 9, where = '', n = 0;
        while (n < 600 && g.mode !== 'foot') {
          await step(2); n += 2; if (g.mode !== 'foot' && !g.interactions.active) continue;
          g.scene.updateMatrixWorld(true);
          for (const [name, b] of Object.entries(g.walker.av.bones)) { if (!b?.matrixWorld || /Toe_?End|HeadTop|Hand\w+4$|root/i.test(name)) continue; const e = b.matrixWorld.elements, h = e[13] - g.world.heightAt(e[12], e[14], c.rigid.floor + .6); if (h < low) { low = h; where = name + ' at ' + (n / 60).toFixed(2); } if (h < -.07) (out.under ||= {})[way + ' ' + name] = [...((out.under ||= {})[way + ' ' + name] || []), (n / 60).toFixed(2) + ':' + h.toFixed(2)].slice(0, 5); }
        }
        const w = g.walker; out.exit[way] = { mode: g.mode, low: +low.toFixed(3), where, s: +(n / 60).toFixed(1), door: [...(c.doors?.values?.() ?? [])].map((d) => d.state + (d.owner ? ' held' : '')).join(), off: +Math.hypot(w.x - c.x, w.z - c.z).toFixed(2) };
        if (g.mode !== 'foot') break;
        // back in: on its wheels again, through the door
        Object.assign(c, { rigid: null, condition: null }); c.y = g.world.heightAt(c.x, c.z, c.y); await step(20);
        { const a = -(c.dims.W / 2 + .95), b = c.driver.position.z - .3, k = Math.cos(c.yaw), q = Math.sin(c.yaw); w.x = c.x + k * a + q * b; w.z = c.z - q * a + k * b; } await step(2); __press('KeyF');
        for (let i = 0; i < 90 && g.mode !== 'car'; i++) await step(10);
        if (g.mode !== 'car') { out.exit[way].back = 'could not get in again'; break; }
      }
      return out;
    });
    console.log(model, JSON.stringify(r));
    check(Math.abs(r.sideLater) < .5 && r.sideHealth > 30, `${model}: left alone on its side it stays there and does not burn (up ${r.side} → ${r.sideLater}, health ${r.sideHealth})`);
    for (const way of ['left', 'right']) check(r['rock_' + way] && r['rock_' + way] <= 6, `${model}: rocked back onto its wheels from its ${way} side in ${r['rock_' + way]} s`);
    check(r.fire > 1.5 && r.fire < 9, `${model}: on fire after ${r.fire} s on its roof`);
    for (const way of ['left', 'right', 'roof']) { const e = r.exit[way]; check(e?.mode === 'foot' && e.low > -.07 && e.s < 6 && !e.back && !/held/.test(e.door), `${model}: out of it ${way}: ${JSON.stringify(e)}`); }
    check(!errors.length, `${model}: no page errors ${errors.slice(0, 2)}`);
    await page.close();
  }));
} finally { await browser.close(); }
console.log(bad.length ? `FAIL ${bad.length}` : 'PASS'); process.exitCode = bad.length ? 1 : 0;
