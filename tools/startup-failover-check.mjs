// Exercise the real city loader with a mirror that stops responding before
// headers, after the first body chunk, and while loading a canvas image.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname } from 'node:path';
import { launch, ROOT } from './headless.mjs';

const stuck = ['/assets/osm/road.json', '/assets/osm/land.png', '/assets/osm/streets.json'];
const arrivals = new Set();
const local = [];
const types = {'.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.json':'application/json',
  '.wasm':'application/wasm', '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp'};
function serve(path, res) {
  if (!/^\/(assets|lib|src)\//.test(path) && path !== '/index.html') return res.writeHead(404).end();
  res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
  try { res.end(readFileSync(join(ROOT, path))); }
  catch { res.writeHead(404).end(); }
}
const game = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  local.push(path);
  if (path === '/lib/basis/basis_transcoder.wasm') return;
  serve(path === '/' ? '/index.html' : path, res);
});
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (!path.startsWith('/assets/') && !path.startsWith('/lib/')) return res.writeHead(404).end();
  if (stuck.includes(path)) {
    arrivals.add(path);
    if (path.endsWith('streets.json')) res.write('invalid partial body');
    return;
  }
  if (path === '/assets/test-cancel') return;
  if (path === '/assets/test-slow') {
    res.write('one');
    setTimeout(() => res.write('two'), 7000);
    setTimeout(() => res.end('three'), 14000);
    return;
  }
  serve(path, res);
});
const { browser, context } = await launch({ width: 960, height: 540 });
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const host = 'http://127.0.0.1:' + server.address().port;
  await context.addInitScript((origin) => {
    window.__assetHost = origin;
    window.__assetFolder = '/assets/';
  }, host);
  await new Promise(resolve => game.listen(0, '127.0.0.1', resolve));
  const site = 'http://127.0.0.1:' + game.address().port;
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/open-meteo\.com/, route => route.abort());
  await page.goto(site + '/?debug&intro=0&autostart&q=balanced&traffic=8', {waitUntil:'commit'});
  await page.waitForFunction(() => window.__nearHost, null, {timeout: 10000});
  const result = await page.evaluate(async () => {
    const controller = new AbortController();
    const cancel = fetch('/assets/test-cancel', { signal: controller.signal }).catch(e => e.name);
    controller.abort();
    // Also exercise the reverse path. A reload starts on the custom domain.
    const [slow, decoder] = await Promise.all([
      fetch('/assets/test-slow').then(r => r.text()),
      fetch('/lib/basis/basis_transcoder.wasm', { cache: 'reload' }).then(r => r.arrayBuffer()),
    ]);
    return [await cancel, slow, window.__nearHost, WebAssembly.validate(decoder)];
  });
  assert.deepEqual(result, ['AbortError', 'onetwothree', host, true]);
  await page.waitForFunction(() => window.__boot?.ready, null, {timeout: 90000});
  assert.deepEqual([...arrivals].sort(), [...stuck].sort());
  for (const path of stuck) assert.equal(local.filter(name => name === path).length, 1, path);
  assert(!local.includes('/assets/test-cancel'), 'cancelled request was retried');
  assert(await page.evaluate(() => ['RXDeva','RXHwy'].every(f => [...document.fonts].some(face => face.family === f && face.status === 'loaded'))));
  assert.deepEqual(errors, []);
  console.log('PASS stalled headers, partial response, image, slow stream, abort, city ready', await page.evaluate(() => window.__boot));
} finally {
  await browser.close();
  game.close();
  game.closeAllConnections();
  server.close();
  server.closeAllConnections();
}
