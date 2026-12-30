// The start hands some of its sums to workers (src/core/beside.js). Is the city the same when their files fail, and when they
// never come?   node tools/benchmarks/start-workers-check.mjs <build>
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { serve, visit, QUERY } from './startup-host.mjs';

const build = process.argv[2], find = (folder, start) => readdirSync(folder).find((name) => name.startsWith(start));
const play = find(build, 'play-'), code = play + '/' + find(build + '/' + play, 'code-') + '/', WORKERS = /\/(atlas|scan|synth)-worker\.js$/;
const ways = {
  usual: {},
  broken: { transform: (path, text) => WORKERS.test(path) ? 'throw new Error("no worker");' : text },
  stalled: { stall: (path) => WORKERS.test(path) },
};
const made = {};
for (const [way, options] of Object.entries(ways)) {
  const server = await serve(build, options), context = await visit(), page = await context.newPage();
  await page.goto(server.origin + '?' + QUERY, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__boot?.ready && window.__game.sound.amb, null, { timeout: 60000 });
  made[way] = await page.evaluate(async (base) => {
    const sum = (array, x = 2166136261) => { const b = new Uint8Array(array.buffer, array.byteOffset, array.byteLength); for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i], 16777619); return x >>> 0; };
    const from = (path) => import(new URL(base + path, document.baseURI).href), { FACADE } = await from('render/house-pbr.js'), G = (await from('render/ground-pbr.js')).groundSet(), walls = [];
    __game.scene.traverse((o) => { for (const m of [o.material].flat()) if (m?.emissiveMap?.image?.data && m.map?.image?.width >= 2048 && !walls.includes(m)) walls.push(m); });
    let sound = 0; const hear = (it) => { if (it.getChannelData) for (let c = 0; c < it.numberOfChannels; c++) sound = sum(it.getChannelData(c), sound); else Object.values(it).forEach(hear); };
    const { noise, calls, room } = __game.sound.amb; hear(noise); hear(calls); hear(room.buffer);
    return { boot: Math.round(__boot.ready), houses: [sum(FACADE.albedo.image.data), sum(FACADE.normal.image.data)], ground: [sum(G.alb.image.data), sum(G.nrm.image.data)],
      walls: walls.map((m) => [sum(m.map.image.data), sum(m.emissiveMap.image.data)]), sound };
  }, code);
  console.log(way, JSON.stringify(made[way])); await context.close(); server.close();
}
assert(made.usual.walls.length, 'the walls have their picture');
for (const way of ['broken', 'stalled']) assert.deepEqual({ ...made[way], boot: 0 }, { ...made.usual, boot: 0 }, way);
console.log('PASS the same city without its workers');
