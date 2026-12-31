// Bad connections and memory in the running game, against a real HTTP server (tools/fault-server.mjs).
//   node tools/rc-streaming-check.mjs [boot fatal offline slow cold station]     (default: all; ~30-60 s each)
// boot     one failed request in each asset class: the game still starts
// fatal    a file that is really gone: the download message with Retry, promptly
// offline  connection lost while playing: a message, no request storm, streets back on reconnect
// slow     a link that needs more than 20 s for one district still gets it
// cold     cold-storage worker cannot be loaded: no tile is lost
// station  Patna Junction asked for while offline still loads later, and repeated visits do not pile up
// SOURCE_ROOT=<dir with src/> runs other sources over the same assets (to see a check fail without its fix).
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, ROOT } from './headless.mjs';
import { faultServer } from './fault-server.mjs';

const sourceRoot = path.resolve(process.env.SOURCE_ROOT || ROOT);
const { browser } = await launch({ width: 960, height: 540 });

async function visit(fault, query = '') {
  const server = await faultServer({ sourceRoot, fault });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/open-meteo/, (route) => route.abort());
  await page.goto(server.origin + '?debug&autostart&start=drive&q=low&traffic=10&loc=marine-drive&mode=custom&weather=clear&hour=14' + query);
  const settled = async () => {
    await page.waitForFunction(() => document.querySelector('.fail') || (window.__boot?.ready && !document.getElementById('loading')), null, { timeout: 100000 });
    return page.evaluate(() => document.querySelector('.fail')?.innerText ?? '');
  };
  const start = async () => assert.equal(await settled(), '', 'the game must start');
  const link = async (up) => { server.offline = !up; await context.setOffline(!up); };
  // the car to a place on the drive (metres along it) or to the station forecourt
  const go = (where) => page.evaluate(async (where) => {
    const { car, world, camS } = window.__game;
    let to;
    if (where === 'station') {
      const { cityTransform: { origin } } = await import('/src/locations/patna-junction/geo.js');
      to = { x: origin.x - 60, z: origin.z + 20 }; to.y = world.terrainAt(to.x, to.z) + .5;
    } else { const road = world.cws[0], i = Math.round(where / road.len * (road.n - 1)); to = world.poseAt(road.x[i], road.z[i], 0, 0); }
    Object.assign(car, to, { vx: 0, vz: 0, vf: 0, speed: 0 }); camS.init = false;
  }, where);
  const tiles = () => page.evaluate(() => {
    const { world, car } = window.__game, t = world.streetTiles, c = world.chunks;
    return { ready: t.readyAt(car.x, car.z), failed: t.failed, urgent: c.urgent, evictions: c.counters.evictions, toast: document.getElementById('toast').innerText,
      lost: [...c.geos.keys()].filter((g) => !g.attributes.position.array.length && !c.geos.get(g).packed).length };
  });
  return { server, page, context, errors, settled, start, link, go, tiles, close: async () => { await context.close(); await server.close(); } };
}

const checks = {
  async boot() {
    const once = [[/models\/traffic\.glb/, { status: 503 }], [/cars\/Swift\.glb/, { html: true }], [/trees\/tree_a_diff/, { cut: true }],
      [/draco_decoder\.wasm/, { status: 503 }], [/osm\/chunks\/index\.json/, { cut: true }], [/city\/buildings\/index\.json/, { status: 503 }],
      [/houses\/red_bricks_04_diff/, { status: 503 }], [/patna-dusk\.env/, { cut: true }], [/street-worker\.js/, { status: 503 }], [/crowd-motion/, { cut: true }]];
    const seen = new Set();
    const v = await visit((file) => { const hit = once.find(([name]) => name.test(file) && !seen.has(name)); if (hit) { seen.add(hit[0]); return hit[1]; } });
    await v.start();
    assert.equal(seen.size, once.length, 'every fault must have been met');
    assert.deepEqual(v.errors, []);
    await v.close();
  },
  async fatal() {
    const v = await visit((file) => /models\/traffic\.glb/.test(file) ? { status: 404 } : undefined), at = Date.now();
    const text = await v.settled();
    assert.match(text, /Couldn’t load/); assert.match(text, /retry/i);
    assert.ok(Date.now() - at < 15000, `the message took ${Date.now() - at} ms`);
    await v.close();
  },
  async offline() {
    const v = await visit();
    await v.start();
    await v.link(false); await v.go(12000);
    await v.page.waitForTimeout(12000);
    const out = await v.tiles();
    assert.match(out.toast, /offline/i, 'the player is told why the streets are missing');
    assert.ok(out.failed <= 8, 'failed requests back off: ' + out.failed);
    await v.link(true);
    await v.page.waitForFunction(() => { const { world: w, car } = window.__game; return w.streetTiles.readyAt(car.x, car.z); }, null, { timeout: 6000 });
    await v.page.waitForFunction(() => /restored/.test(document.getElementById('toast').innerText), null, { timeout: 4000 });
    await v.close();
  },
  async slow() {
    const v = await visit();
    await v.start();
    v.server.rate = 4500; await v.go(12000);   // the tile here needs well over 20 s at this rate
    await v.page.waitForFunction(() => { const { world: w, car } = window.__game; return w.streetTiles.readyAt(car.x, car.z); }, null, { timeout: 75000 });
    assert.equal((await v.tiles()).failed, 0, 'no download may be thrown away while data arrives');
    await v.close();
  },
  async cold() {
    const v = await visit((file) => /cold-worker/.test(file) ? { status: 503 } : undefined, '&streamMB=30');   // a tiny budget forces eviction
    await v.start();
    for (const s of [14000, 1500]) { await v.go(s); await v.page.waitForTimeout(4000); }
    const t = await v.tiles();
    assert.ok(t.evictions > 100); assert.equal(t.lost, 0, 'tiles lost'); assert.equal(t.urgent, 0);
    await v.close();
  },
  async station() {
    const v = await visit(undefined, '&q=balanced&traffic=5');
    await v.start();
    const cdp = await v.context.newCDPSession(v.page);
    const here = (on) => v.page.waitForFunction((on) => !!window.__game.world.stationCrowd === on, on, { timeout: 40000 });
    await v.link(false); await v.go('station'); await v.page.waitForTimeout(5000); await v.link(true);
    await here(true);
    for (let i = 0; i < 4; i++) {
      await v.go(1000); await here(false); await v.page.waitForTimeout(1000);
      if (i < 3) { await v.go('station'); await here(true); await v.page.waitForTimeout(1000); }
    }
    const { result } = await cdp.send('Runtime.evaluate', { expression: "import('three').then((t) => t.Group.prototype)", awaitPromise: true });
    await cdp.send('HeapProfiler.collectGarbage');
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
    const kept = (await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true,
      functionDeclaration: "function () { return this.filter((o) => o.name === 'patna-junction-rail').length; }" })).result.value;
    console.log('  stations still in memory after 4 visits:', kept);
    assert.ok(kept <= 1, `${kept} released stations are still in memory (about 58 MB each)`);
    await v.close();
  },
};

const names = process.argv.slice(2); let bad = 0;
for (const name of names.length ? names : Object.keys(checks)) {
  const at = Date.now();
  try { await checks[name](); console.log('PASS', name, Math.round((Date.now() - at) / 1000) + 's'); }
  catch (error) { bad++; console.log('FAIL', name, error.message.split('\n')[0]); }
}
await browser.close();
process.exit(bad ? 1 : 0);
