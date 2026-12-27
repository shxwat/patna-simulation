// The packed game starts again when the player comes back to it: node tools/release-reload-check.mjs [dist]
// Serves a packed release (node deploy/cloudflare/build.mjs stage --dry-run) with a real browser cache and with the
// page's preloads repeated in a Link header, as Cloudflare Pages may send them. That header reaches the browser before
// the page's import map: modules that needed the map were linked without it, and every reload ended in an error.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { launch } from './headless.mjs';

const dist = resolve(process.argv[2] || 'dist'), html = readFileSync(join(dist, 'index.html'), 'utf8');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const link = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(([, url]) => `<${url}>; rel="modulepreload"`).join(', ');
assert.ok(link, 'the page preloads its modules');
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname), file = join(dist, path === '/' ? 'index.html' : path);
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': path.startsWith('/play-') ? 'public, max-age=31536000, immutable' : 'no-cache', ...(path === '/' ? { link } : {}) });
  response.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
const { browser, context } = await launch({ width: 640, height: 400 });
try {
  const page = await context.newPage(), errors = [], url = `http://127.0.0.1:${server.address().port}/`;
  page.on('pageerror', (error) => errors.push(error.message));
  const starts = async (name) => {
    await page.waitForFunction(() => document.querySelector('.fail') || window.__started, null, { timeout: 45000 });
    assert.equal(await page.evaluate(() => document.querySelector('.fail')?.innerText || ''), '', name);
    assert.deepEqual(errors, [], name);
    console.log('PASS ' + name);
  };
  // main.js has run once the loader reports a stage of the game
  await context.addInitScript(() => { const look = setInterval(() => { if (document.querySelector('.fail') || +document.querySelector('.bar')?.getAttribute('aria-valuenow') >= 20) { window.__started = true; clearInterval(look); } }, 100); });
  await page.goto(url); await starts('first visit');
  for (const n of [1, 2]) { await page.reload(); await starts('reload ' + n); }
  await page.goto('about:blank'); await page.goto(url); await starts('coming back');
} finally { await browser.close(); server.close(); }
