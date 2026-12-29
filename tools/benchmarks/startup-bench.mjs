// How long the game takes to start, and where the time goes.
//   node tools/benchmarks/startup-bench.mjs <build>[,<build>...] [--rounds=2] [--net=fast|slow] [--cpu=4] [--seconds=8] [--gl] [--profile=<file>] [--shots=<folder>] [--json=<file>] [--query=...]
// Builds (startup-build.mjs) take turns within a round, so what else the computer does falls on all of them alike. Every
// round is a first visit in a new profile followed by a repeat visit in the same one. --seconds: drive on for that long.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { loadavg } from 'node:os';
import { QUERY, serve, visit } from './startup-host.mjs';

const args = process.argv.slice(2), option = (name, or) => { const hit = args.find((a) => a === '--' + name || a.startsWith('--' + name + '=')); return hit ? hit.slice(name.length + 3) || true : or; };
const builds = args[0].split(','), rounds = +option('rounds', 2), seconds = +option('seconds', 8), cpu = +option('cpu', 1), net = option('net');
const NET = { fast: { latency: 25, downloadThroughput: 100e6 / 8, uploadThroughput: 20e6 / 8 }, slow: { latency: 90, downloadThroughput: 16e6 / 8, uploadThroughput: 4e6 / 8 } };
const out = [];

const glTimes = () => {
  const spent = window.__gl = {}, P = WebGL2RenderingContext.prototype;
  for (const name of Object.getOwnPropertyNames(P)) {
    const own = Object.getOwnPropertyDescriptor(P, name).value;
    if (typeof own !== 'function') continue;
    const at = spent[name] = [0, 0, 0];
    P[name] = function () { const t = performance.now(); try { return own.apply(this, arguments); } finally { const ms = performance.now() - t; at[0]++; at[1] += ms; if (ms > at[2]) at[2] = ms; } };
  }
};
const quantile = (list, q) => list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0;
export function frames(ms) {   // average, 1 % low, p95, p99 and worst of the frame intervals
  const sorted = [...ms].sort((a, b) => a - b), sum = ms.reduce((a, b) => a + b, 0), worst = sorted.slice(-Math.max(1, Math.round(ms.length / 100)));
  const r = (n) => +n.toFixed(1);
  return { fps: r(1000 * ms.length / sum), low1: r(1000 * worst.length / worst.reduce((a, b) => a + b, 0)), p95: r(quantile(sorted, .95)), p99: r(quantile(sorted, .99)), max: r(sorted.at(-1) || 0) };
}

for (let round = 0; round < rounds; round++) for (const build of round % 2 ? [...builds].reverse() : builds) {
  const server = await serve(build), context = await visit();
  if (option('gl')) await context.addInitScript(glTimes);
  await context.addInitScript(() => {
    performance.setResourceTimingBufferSize(8000);
    window.__long = []; new PerformanceObserver((list) => { for (const e of list.getEntries()) __long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  });
  try {
    for (const kind of ['first', 'repeat']) {
      const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
      page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text().slice(0, 200)); });
      await cdp.send('Performance.enable');
      if (net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET[net] }); }
      if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
      if (option('profile')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
      await page.goto(server.origin + '?' + option('query', QUERY), { waitUntil: 'commit' });
      await page.waitForFunction(() => window.__boot?.ready || document.getElementById('loading')?.dataset.failed, null, { timeout: 400000, polling: 100 });
      if (option('profile')) writeFileSync(`${option('profile')}-${basename(build)}-${kind}.cpuprofile`, JSON.stringify((await cdp.send('Profiler.stop')).profile));
      const run = { build: basename(build), kind, round, load: +loadavg()[0].toFixed(1), ...await page.evaluate(() => {
        const net = performance.getEntriesByType('resource'), blocked = __long.filter(([at]) => at < __boot.ready);
        return { boot: { ...__boot }, files: net.length, fromCache: net.filter((r) => !r.transferSize && r.decodedBodySize).length, MB: +(net.reduce((n, r) => n + r.transferSize, 0) / 1e6).toFixed(1),
          longest: Math.max(0, ...blocked.map((l) => l[1])), blocked: blocked.reduce((n, l) => n + l[1], 0), phases: window.__game?.world.stats.phases,
          gl: window.__gl && Object.entries(__gl).filter(([, v]) => v[1] > 40).sort((a, b) => b[1][1] - a[1][1]).map(([k, v]) => [k, v[0], Math.round(v[1]), Math.round(v[2])]) };
      }) };
      if (seconds) {
        if (option('shots')) { mkdirSync(option('shots'), { recursive: true }); await page.screenshot({ path: join(option('shots'), `${basename(build)}-${kind}${round}.png`) }); }
        await page.keyboard.down('w');
        const ms = await page.evaluate((length) => new Promise((done) => { const list = [], begun = performance.now(); let last = begun; requestAnimationFrame(function next(now) { if (now > last) list.push(now - last); last = Math.max(last, now); if (now - begun < length) requestAnimationFrame(next); else done(list); }); }), seconds * 1000);
        await page.keyboard.up('w');
        run.frames = frames(ms); run.firstSecond = Math.round(Math.max(...ms.slice(0, 60)));
      }
      const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
      run.heapMB = Math.round(metrics.JSHeapUsedSize / 1048576);
      Object.assign(run, await page.evaluate(() => ({ programs: __game?.renderer.info.programs.length, ...__game?.renderer.info.memory })).catch(() => ({})), { errors });
      out.push(run);
      const b = run.boot, d = (a, z) => String((b[z] ?? 0) - (b[a] ?? 0)).padStart(5);
      console.log(`${run.build.padEnd(12)} ${kind.padEnd(6)} ready ${(b.ready / 1000).toFixed(1).padStart(5)} s | files${String(b.downloaded).padStart(6)} build${d('downloaded', 'built')} life${d('built', 'attached')} cast${d('attached', 'cast')} gpu${d('cast', 'prewarmed')} view${d('prewarmed', 'ready')} | ${run.MB} MB, load ${run.load}, longest task ${run.longest} | ${JSON.stringify(run.frames || {})} heap ${run.heapMB} ${errors.length ? 'ERRORS ' + errors.slice(0, 2) : ''}`);
      if (run.gl) console.log(run.gl.map((g) => g.join(' ')).join('\n'));
      await page.close();
    }
  } finally { await context.close(); server.close(); }
}
if (option('json')) writeFileSync(option('json'), JSON.stringify(out, null, 1));
for (const build of builds) for (const kind of ['first', 'repeat']) {
  const list = out.filter((r) => r.build === basename(build) && r.kind === kind).map((r) => r.boot.ready / 1000).sort((a, b) => a - b);
  console.log(basename(build).padEnd(12), kind.padEnd(6), 'median', quantile(list, .5).toFixed(1), 's  all', list.map((s) => s.toFixed(1)).join(' '));
}
