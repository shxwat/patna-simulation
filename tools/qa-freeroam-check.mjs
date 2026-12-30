// The findings of the free roam test of 30 December: repair pins on foot and under the flyover, names on the city map,
// the game clock, and everything around a police station: its steps, its jeep, the lens in its yard and its constable.
//   node tools/qa-freeroam-check.mjs map | station      one half; both without a name
// SOURCE_ROOT=<dir with src/> runs it on another copy of the source. SHOTS=<dir> keeps pictures.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const only = process.argv[2], shots = process.env.SHOTS, failed = [];
const verdict = (name, ok, detail) => { console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(detail)); if (!ok) failed.push(name); };

async function open(query) {
  const { browser, context } = await launch({ width: 1280, height: 800 });
  const { page, errors } = await openPage(context, '?capture&intro=0&start=drive&q=low&loc=marine-drive&simSeed=3&car=Fortuner' + query,
    process.env.SOURCE_ROOT ? { sourceRoot: process.env.SOURCE_ROOT } : {});
  await page.waitForFunction(() => window.__step, null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = window.__game;
    window.tick = (n, keys = [], draw = false) => { for (let i = 0; i < n; i++) window.__step(1 / 60, keys, draw); };
    window.pause = (ms) => new Promise((r) => setTimeout(r, ms));
    window.afoot = (x, z, yaw) => { g.interactions.active = null; g.walker.x = x; g.walker.z = z; g.walker.y = g.world.walkAt(x, z, g.world.terrainAt(x, z)); g.walker.yaw = yaw; g.camS.init = false; };
    window.arrive = async (x, z) => { for (let i = 0, ok = 0; i < 400 && ok < 4; i++) { tick(1, [], i % 4 === 0); await pause(8); ok = g.world.streetTiles.coreReady(g.camera.position, { x, z }) ? ok + 1 : 0; } };
  });
  const shot = async (name) => { if (shots) { await page.evaluate(() => window.__step(1 / 60, [], true)); await page.screenshot({ path: `${shots}/${name}.png` }); } };
  return { browser, page, errors, shot };
}
const attempt = (page, fn, arg) => page.evaluate(fn, arg).catch((error) => ({ error: error.message.split('\n')[0] }));

async function map() {
  const { browser, page, errors, shot } = await open('&traffic=0');   // live clock
  try {
    let r = await attempt(page, async () => {
      const g = __game, m = g.fullmap; await m.ready();
      // the banner on every street round the museum: "street · landmark"
      const all = new Set();
      for (const s of g.world.streets) for (const [x, z] of s.pts) if (Math.hypot(x + 1593, z + 342) < 260) all.add(g.world.zoneAt(z, x));
      return { all: [...all] };
    });
    verdict('FR-08 museum name', !r.error && r.all.some((n) => / · Buddha Smriti Museum$/.test(n)) && !r.all.some((n) => /Smirti/.test(n)), r);

    r = await attempt(page, async () => {
      const g = __game, m = g.fullmap;
      const c = g.world.policeStations.find((s) => /Buddha Colony/.test(s.name)), wrote = [];
      m.openMap(); m.setView(c.x, c.z, innerWidth / 6500);
      const P = CanvasRenderingContext2D.prototype, fill = P.fillText;
      P.fillText = function (t, x, y) {
        if (/ garage$| Police Station$/.test(t)) {
          const at = this.getTransform(), k = devicePixelRatio, w = this.measureText(t).width;
          const left = at.e / k + x - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0), mid = at.f / k + y;
          wrote.push({ t, l: left, r: left + w, y: mid });
        }
        return fill.apply(this, arguments);
      };
      m.step(new Set(), new Set()); P.fillText = fill;
      const hits = [];
      wrote.forEach((a, i) => wrote.slice(i + 1).forEach((b) => { if (a.l < b.r && a.r > b.l && Math.abs(a.y - b.y) < 11) hits.push([a.t, b.t]); }));
      return { names: wrote.length, hits };
    });
    verdict('FR-03 names apart', !r.error && r.names > 6 && !r.hits.length, r);
    await shot('fr03-map');

    r = await attempt(page, async () => {
      const g = __game, m = g.fullmap; m.close();
      const core = document.querySelector('#envPanel'), row = () => [...core.querySelectorAll('.envRow')].find((e) => /Time/.test(e.textContent)).textContent;
      const { car } = g, home = g.world.playerHome.parking;
      // where the player of the report stood: Digha Ghat, two kilometres by road
      const way = m.travel; let ahead = null;
      __press('KeyG'); tick(2);
      const before = row();
      document.querySelector('#fmap [data-a="repair"]').click();
      const pin = m.waypoint, start = [car.x, car.y, car.z], no = way.refusal(pin);
      let done = false; const go = way.go(pin, 2000).then((v) => { done = true; return v; });
      const t0 = performance.now();
      while (!done && performance.now() - t0 < 60000) { g.frame(1 / 60); await pause(4); }   // the camera goes on while the world is held
      const there = done && await go; tick(5);
      m.hudTick(document.createElement('canvas').getContext('2d'), 220, car.x, car.z, car.yaw);
      ahead = row();
      return { no, there, start, from: home.y, y: car.y, gap: Math.hypot(car.x - home.x, car.z - home.z), route: m.route?.remaining, pin: !!m.waypoint, hud: document.querySelector('#wpDist').innerText, before, ahead };
    });
    verdict('FR-02 arrives on the level of the garage', r.there === true && Math.abs(r.y - r.from) < 3 && (r.route ?? r.gap) < 500, r);
    verdict('FR-09 the clock says it is ahead', /real clock/.test(r.before) && !/real clock/.test(r.ahead), [r.before, r.ahead]);
    await shot('fr02-arrival');

    r = await attempt(page, async () => {
      const g = __game, m = g.fullmap, { world: W, car, walker } = g; let ok = 0;
      const y = car.y; for (let i = 0; i < 40 && g.mode === 'car'; i++) { if (!i) __press('KeyF'); tick(20); }
      if (g.mode !== 'foot') throw Error('still in the car, y ' + y);
      for (const s of W.sprayGarages.list) {
        const [x, z] = s.toWorld(0, 60); Object.assign(walker, { x, z, y: s.y });
        document.querySelector('#fmap [data-a="repair"]').click();
        if (!m.waypoint?.repair) throw Error('no pin at ' + s.name);
        m.clearWaypoint(); ok++;
      }
      return { ok, of: W.sprayGarages.list.length };
    });
    await page.waitForTimeout(50);   // an error in the click handler arrives on its own
    const thrown = errors.filter((e) => /pageerror/.test(e)).length;
    verdict('FR-10 repair on foot', r.ok > 5 && r.ok === r.of && !thrown, { ...r, thrown });
    verdict('map: page errors', !errors.length, errors);
  } finally { await browser.close(); }
}

async function station() {
  const { browser, page, errors, shot } = await open('&mode=custom&hour=15&weather=clear&traffic=6');
  try {
    let r = await attempt(page, async () => {
      const g = __game, W = g.world, s = W.policeStations.find((p) => /Beur/.test(p.name)), jeep = W.parked.find((v) => v.key === 'parked:police:' + s.id) || null;
      window.S = s; window.J = jeep;
      for (let i = 0; i < 40 && g.mode === 'car'; i++) { if (!i) __press('KeyF'); tick(20); }
      const [x, z] = s.at(0, -6.2); afoot(x, z, s.yaw + Math.PI); await arrive(x, z);
      const heights = [];
      g.camS.yaw = s.yaw + Math.PI; g.camS.uYaw = 0;
      for (let i = 0; i < 9; i++) { tick(16, ['KeyW']); heights.push(+(g.walker.y - s.y).toFixed(2)); }
      return { mode: g.mode, jeep: !!jeep, heights };
    });
    verdict('FR-04 feet on the verandah', Math.abs(r.heights?.at(-1) - .42) < .05, r);
    await shot('fr04-verandah');
    r = await attempt(page, async () => { __press('Space'); let top = 0; for (let i = 0; i < 80; i++) { tick(1); top = Math.max(top, __game.walker.y - S.y); } return { y: +(__game.walker.y - S.y).toFixed(2), top: +top.toFixed(2) }; });
    verdict('FR-04 after a jump', r.top > .8 && Math.abs(r.y - .42) < .05, r);

    r = await attempt(page, async () => {
      const g = __game, W = g.world; J ||= W.parked.find((v) => v.key === 'parked:police:' + S.id);
      const side = [J.x + Math.cos(J.yaw) * -1.6, J.z - Math.sin(J.yaw) * -1.6];
      afoot(...side, J.yaw + Math.PI / 2); tick(4);
      await (async () => { for (let i = 0; i < 200 && !S.post.agent; i++) { tick(2); await pause(8); } })();
      const prompt = document.querySelector('#prompt').textContent;
      __press('KeyF'); tick(2);
      let bar = 0, n = 0; const seen = () => { const v = g.interactions.active?.pv || g.car; n++; v.body.traverse((o) => { if (o.name === 'Police light bar' && o.visible) bar++; }); };
      for (let i = 0; i < 60 && g.mode === 'foot'; i++) { tick(10); seen(); }
      seen();
      return { prompt, mode: g.mode, bar, n, agent: !!S.post.agent, level: g.police.level };
    });
    verdict('FR-05 light bar stays', r.mode === 'car' && r.bar === r.n, r);

    r = await attempt(page, async () => {
      const g = __game; g.camS.mode = 0; g.camS.init = false; tick(90, [], true);
      const { camera, car } = g; camera.updateMatrixWorld();
      // the nearest ground ahead of the bonnet that the lens sees below the middle of the picture
      const V = camera.position.constructor, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const roof = new V(car.x + fx * car.dims.L * .12, car.y + car.dims.H, car.z + fz * car.dims.L * .12).project(camera).y;
      return { lift: +(camera.position.y - car.y - car.dims.H).toFixed(2), arm: +g.camS.arm.toFixed(2), roofLine: +roof.toFixed(2) };
    });
    verdict('FR-06 the lens clears the roof', r.lift > 1.6, r);
    await shot('fr06-yard');

    r = await attempt(page, async () => {
      const g = __game, p = g.police; p.clear(); p.report('vehicle', 2);
      const log = []; let level = 0;
      // creep about in the yard, never stopping long enough for the arrest
      for (let i = 0; i < 40 * 6 && p.level; i++) { g.car.vx = g.car.vz = 0; p.update(1 / 6, { x: g.car.x, y: g.car.y, z: g.car.z, yaw: g.car.yaw, dims: g.car.dims, speed: 2.2 }, true, [], g.camera); if (i % 30 === 0) log.push(p.status); level = p.level; }
      const inside = { level: p.level, log: [...new Set(log)] };
      p.clear(); p.report('vehicle', 2);
      const [x, z] = S.at(400, 400);
      for (let i = 0; i < 60 * 6 && p.level; i++) { p.route = null; p.nextDispatch = 1e9; p.update(1 / 6, { x, y: g.car.y, z, yaw: 0, dims: g.car.dims, speed: 2.2 }, true, [], g.camera); }
      const outside = p.level;
      p.clear(); p.arrest?.reset(); tick(120); p.report('vehicle', 2); let stop = '';
      for (let i = 0; i < 1500 && !p.detained; i++) { tick(1); if (p.detained) stop = (i / 60).toFixed(1) + 's'; }
return { ...inside, outside, stop, detained: p.detained, last: level };
    });
    verdict('FR-07 no hiding in the yard', r.level === 2 && r.outside === 0, r);
    verdict('FR-07 the constable comes over', !!r.stop, r);

    r = await attempt(page, async () => {
      const g = __game, W = g.world; g.police.clear(); g.police.releaseAt = 0; tick(420);
      if (g.mode === 'car') for (let i = 0; i < 40 && g.mode === 'car'; i++) { if (!i) __press('KeyF'); tick(20); }
      const own = g.parked.find((v) => v.variant === 'Fortuner'), [x, z] = S.at(0, 14);
      Object.assign(own, { x, z, y: W.heightAt(x, z), yaw: S.yaw + Math.PI / 2, vx: 0, vz: 0, speed: 0, rigid: null });
      const near = () => { const o = own.yaw; afoot(own.x - Math.cos(o) * 1.5, own.z + Math.sin(o) * 1.5, o + Math.PI / 2); tick(16); };
      near(); const before = document.querySelector('#prompt').textContent;
      own.condition = { health: 0, burnUntil: 1e9 }; tick(16);
      const burning = document.querySelector('#prompt').textContent;
      __press('KeyF'); tick(30); const entered = !!g.interactions.active || g.mode === 'car';
      own.condition = null; near(); g.hp = 100; const after = document.querySelector('#prompt').textContent;
      return { before, burning, entered, after };
    });
    verdict('FR-01 no way into a fire', /Get in/.test(r.before) && /Stay clear/.test(r.burning) && !r.entered && /Get in/.test(r.after), r);
    verdict('station: page errors', !errors.length, errors);
  } finally { await browser.close(); }
}

if (!only || only === 'map') await map();
if (!only || only === 'station') await station();
assert.deepEqual(failed, []);
