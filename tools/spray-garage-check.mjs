// Drive-in garages: every shed can be driven into, the job repairs the car and keeps its paint, and none of
// the ways to interrupt it leaves the player locked in, out of camera or with a leaking scene.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { onSprayLot, SPRAY_LOTS } from '../src/gameplay/spray-lots.js';

for (const [i, a] of SPRAY_LOTS.entries()) {
  assert.ok(onSprayLot(a.x, a.z) && !onSprayLot(a.x + 60, a.z), a.id + ' lot');
  for (const b of SPRAY_LOTS.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 150, a.id + ' too close to ' + b.id);
}
// [model, type, colour it wore in traffic]
const VEHICLES = [['ScorpioS11', 'suv'], ['Thar', 'suv'], ['Swift', 'hatch'], ['Auto', 'auto'], ['Pulsar150', 'bike'], ['Swift', 'hatch', 0x9c1016], ['Bolero', 'suv', 0xe9e8e2]];
const { browser, context } = await launch({ width: 640, height: 360 });
try {
  const { page, errors } = await openPage(context, '?capture&intro=0&mode=custom&hour=12&weather=clear&start=drive&traffic=0&q=balanced&loc=boring-road&simSeed=3&car=Fortuner',
    { transform: (name, text) => name === 'src/main.js' ? text + '\nwindow.__take = (v) => { car.group.visible = false; parked.splice(parked.indexOf(car), 1, v); car = v; v.group.visible = true; v.setDriven(true); };' : text });
  page.on('console', (m) => { if (/shader|WebGLProgram/i.test(m.text()) && m.type() === 'error') errors.push(m.text()); });
  for (let k = 0; !(await page.evaluate(() => !!window.__step)); k++) {
    assert.ok(k < 240 && !errors.length, 'page did not start: ' + errors.join('|'));
    await new Promise((r) => setTimeout(r, 500));
  }
  const only = process.argv[2];   // one garage id: skip the others
  const report = await page.evaluate(async ([only, vehicles]) => {
    const g = window.__game, W = g.world, G = W.sprayGarages, out = [];
    const check = (ok, text) => { if (!ok) throw Error(text + ' ' + JSON.stringify(out.slice(-2))); };
    const tick = (n, keys = []) => { for (let i = 0; i < n; i++) window.__step(1 / 60, keys, false); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const put = async (s, v, turn = Math.PI) => {
      const [x, z] = s.toWorld(0, v), c = g.car;
      Object.assign(c, { x, z, y: W.heightAt(x, z, s.y), yaw: s.yaw + turn, vx: 0, vz: 0, speed: 0, vf: 0, spin: 0, rigid: null });
      c.groundVisuals(W, true); c.render(0, 0);
      for (let i = 0, ok = 0; i < 300 && ok < 5; i++) { g.frame?.(1 / 60); tick(1); await wait(12); ok = W.streetTiles.coreReady(g.camera.position, c) ? ok + 1 : 0; }
      Object.assign(c, { x, z, vx: 0, vz: 0, rigid: null }); c.groundVisuals(W, true);
    };
    const enter = (limit = 420) => { let n = 0; for (; n < limit && !G.busy; n++) tick(1, g.car.speed < 2.8 ? ['KeyW'] : []); return n; };
    const finish = () => { let n = 0; for (; n < 600 && G.busy; n++) tick(1); return n; };
    const leave = () => { let n = 0; for (; n < 420 && (G.phase || n < 60); n++) tick(1, ['KeyW']); return n; };
    const local = (s) => { const dx = g.car.x - s.x, dz = g.car.z - s.z; return [dx * s.c - dz * s.s, dx * s.s + dz * s.c]; };

    // Everything that gives a car its colour, mesh by mesh. The paint must come out exactly as it went in.
    const coat = (c) => {
      const out = [];
      c.chassis.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [o.material].flat()) out.push([o.name, m.color?.getHexString(), m.map?.uuid, m.metalness, m.roughness, o.visible].join('|'));
      });
      return out.join('\n') + '\n' + (c.paintColor?.getHexString() ?? 'authored');
    };
    // both bumpers between the bench and the shutter
    const clear = (s) => { const [, v] = local(s), L = g.car.dims.L / 2; return v + L < 4.6 && v - L > -4.14; };
    // 1. every garage, driven in with the throttle, wrecked engine and a dent
    const { queueDent } = await import('/src/vehicles/damage.js');
    for (const s of G.list) {
      if (only && s.id !== only) continue;
      await put(s, s.apron + 9);
      const c = g.car, dx = Math.sin(c.yaw), dz = Math.cos(c.yaw);
      c.condition = { health: 30, burnUntil: 0 }; g.hp = 60;
      const old = coat(c);
      queueDent(c, { x: c.x + dx * 2, y: c.y + .65, z: c.z + dz * 2 }, { x: -dx, z: -dz }, 15);
      const foreign = W.near(s.z, s.x).filter((o) => o.top > s.y + .3 && o.bottom < s.y + 2 && [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1].some((k) => {
        const e = k * o.hl, dx = o.x + o.s * e - s.x, dz = o.z + o.c * e - s.z, u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c;
        return Math.abs(u) < (v < -3 ? 1.65 : 2.05) && v > -4.1 && v < 5 + s.apron;   // the bench, tyres and tank belong there
      }));
      check(!foreign.length, s.id + ' has something solid inside: ' + JSON.stringify(foreign.map(({ x, z, hw, hl }) => ({ x, z, hw, hl }))));
      const drive = enter();
      check(G.busy, s.id + ' did not start');
      check(clear(s), s.id + ' shutter comes down through the car');
      const ticks = finish();
      check(!G.busy && ticks > 250, s.id + ' job length ' + ticks);
      check(!c.condition && !c.panelHits && g.hp === 100, s.id + ' not repaired');
      check(coat(c) === old, s.id + ' changed the paint');
      check(clear(s), s.id + ' car stands in the shutter');
      check(Math.abs(Math.sin(c.yaw - s.yaw)) < .02 && Math.cos(c.yaw - s.yaw) > .9, s.id + ' faces the door');
      const free = leave(), [u, v] = local(s);
      check(!G.phase && v > 4.5 && Math.abs(u) < 3, s.id + ' could not drive out ' + [u, v]);
      check(!c.condition, s.id + ' hit something on the way out');
      out.push([s.id, drive, ticks, free]);
    }
    const s = G.list.find((x) => x.id === 'exhibition');
    // 1b. a tuk-tuk, a bike, authored two-tone paint and cars taken from traffic keep their colours too
    const Car = g.car.constructor, first = g.car, { Color } = await import('three');
    for (const [variant, type, taken] of vehicles) {
      const car = new Car(g.scene, type, variant, { detailed: true, paint: taken === undefined ? undefined : new Color(taken) });
      window.__take(car);
      await put(s, s.apron + 9);
      const old = coat(car);
      enter(); check(G.busy, variant + ' did not start'); check(clear(s), variant + ' in the shutter'); finish();
      check(coat(car) === old, variant + ' changed the paint'); check(clear(s), variant + ' leaves from the bench');
      leave(); check(!G.phase, variant + ' could not drive out');
      out.push([variant, taken === undefined ? 'own paint' : 'taken from traffic', 'kept']);
      window.__take(first); car.dispose?.();
    }
    // 2. a wanted level goes when nobody is near
    await put(s, s.apron + 9);
    g.police.report('collision', 2); check(g.police.level >= 2, 'wanted level');
    enter(); finish(); check(g.police.level === 0, 'wanted level kept'); leave();
    // 3. a burning car is refused and nothing locks
    await put(s, 0.2); g.car.condition = null; tick(1);
    await put(s, s.apron + 9); g.car.condition = { health: 0, burnUntil: 1e9 }; tick(3);
    Object.assign(g.car, { x: s.x, z: s.z }); tick(20);
    check(!G.busy, 'burning car accepted'); g.car.condition = null; g.hp = 100;
    tick(5); check(G.busy, 'accepted once the fire is out'); finish(); leave();
    // 4. Pressing exit on the threshold must not interrupt entry.
    await put(s, 5);
    window.__press('KeyF'); tick(20);
    check(G.inBay && !G.busy && g.mode === 'car' && !g.interactions.active, 'exited on approach');
    enter(); check(G.busy, 'second visit');
    for (const k of ['KeyR', 'KeyF', 'KeyH', 'KeyC', 'KeyV']) {
      window.__press(k); tick(6);
      check(G.busy && g.mode === 'car' && Math.abs(local(s)[1]) < 5, k + ' left the job: ' + [G.phase, g.mode, local(s)]);
    }
    for (let n = 0; n < 120 && G.phase === 'lower'; n++) tick(1);
    check(G.phase === 'spray', 'missing spray');
    window.__press('KeyF'); tick(20);
    check(g.mode === 'car' && !g.interactions.active, 'exited during spray');
    finish();
    // 5. The shutter has opened but the driver stays seated until clear.
    window.__press('KeyF'); tick(60);
    check(g.mode === 'car' && G.inBay && !g.interactions.active, 'exited in the bay');
    leave();
    check(!G.inBay && !G.phase, 'camera handed back before the bumper cleared the bay');
    tick(120, ['Space']);
    check(!G.inBay, 'exit still blocked outside');
    window.__press('KeyF'); tick(260);
    check(g.mode === 'foot' && !G.phase, 'on foot outside the garage: ' + g.mode + ' ' + G.phase);
    check(Math.hypot(g.camera.position.x - g.walker.x, g.camera.position.z - g.walker.z) < 7, 'camera follows on foot');
    window.__press('KeyF'); tick(260); check(g.mode === 'car', 'back into the car');
    leave();
    // 6. ten visits leave the scene as it was
    const size = () => [g.scene.children.length, g.renderer.info.memory.geometries, g.renderer.info.memory.textures];
    await put(s, s.apron + 9); enter(); finish(); leave(); const before = size();
    for (let i = 0; i < 10; i++) {
      const [x, z] = s.toWorld(0, s.apron + 9);
      Object.assign(g.car, { x, z, yaw: s.yaw + Math.PI, vx: 0, vz: 0, speed: 0, vf: 0, rigid: null }); g.car.groundVisuals(W, true);
      tick(5); enter(); check(G.busy, 'visit ' + i); finish(); leave();
    }
    window.__step(1 / 60, [], true);
    out.push(['ten visits', before, size()]);
    check(size()[1] - before[1] < 12 && size()[2] - before[2] < 6, 'scene grew');
    return out;
  }, [only, VEHICLES]);
  for (const row of report) console.log(JSON.stringify(row));
  assert.deepEqual(errors, []);
  console.log('spray garages PASS');
} finally {
  await browser.close();
}
