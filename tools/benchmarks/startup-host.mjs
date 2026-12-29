// Serves a build made by startup-build.mjs the way the release is served, and opens it in Chromium with a real disk cache.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright-core');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };

// transform(path, text): changes a script on its way out. stall(path, n): true leaves the n-th request for a file hanging.
// late(path): ms to hold a file back, to have the start wait for exactly that one.
// net { latency, rate }: ms before an answer starts, bytes per second shared by all of them. The line is slow here because the
// browser's own throttling makes a page with hundreds of files several times slower than such a line is. Over a line everything
// goes through one HTTP/2 connection and text is packed, as from the real hosts.
export const LINES = { fast: { latency: 30, rate: 100e6 / 8 }, slow: { latency: 90, rate: 16e6 / 8 } };
function certificate() {   // for this run only
  const folder = mkdtempSync(join(tmpdir(), 'startup-host-')), key = join(folder, 'key.pem'), cert = join(folder, 'cert.pem');
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally { rmSync(folder, { recursive: true }); }
}
export async function serve(folder, { transform = null, stall = null, late = null, net = null } = {}) {
  let free = 0;   // when the line has sent all it was given
  const send = async (response, body, wait = 0) => {
    if (wait) await new Promise((go) => setTimeout(go, wait));
    if (!net) return response.end(body);
    await new Promise((go) => setTimeout(go, net.latency));
    for (let at = 0; at < body.length; at += 32768) {
      const part = body.subarray(at, at + 32768), now = performance.now();
      free = Math.max(free, now) + part.length / net.rate * 1000;
      if (free - now > 4) await new Promise((go) => setTimeout(go, free - now));
      if (response.destroyed) return;
      response.write(part);
    }
    response.end();
  };
  const root = resolve(folder), asked = new Map(), files = new Map(), zipped = new Map();
  const listener = (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname), file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    const n = (asked.get(path) || 0) + 1; asked.set(path, n);
    if (stall?.(path, n)) return;
    let body = files.get(file);
    if (!body) {
      body = readFileSync(file);
      if (transform && /\.js$/.test(file)) body = Buffer.from(transform(path, body.toString()));
      files.set(file, body);
    }
    const head = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*',
      'Cache-Control': extname(file) === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
    if (range) {
      const from = +range[1], to = range[2] ? +range[2] : body.length - 1;
      response.writeHead(206, { ...head, 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${body.length}` });
      return send(response, body.subarray(from, to + 1), late?.(path));
    }
    if (net && /\.(html|js|json|css|svg)$/.test(file)) {
      if (!zipped.has(file)) zipped.set(file, gzipSync(body));
      body = zipped.get(file); head['Content-Encoding'] = 'gzip';
    }
    response.writeHead(200, { ...head, 'Content-Length': body.length });
    send(response, body, late?.(path));
  };
  const lines = new Set(), server = net ? createSecureServer(certificate(), listener) : createServer(listener);
  server.on('connection', (line) => { lines.add(line); line.on('close', () => lines.delete(line)); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { origin: `http${net ? 's' : ''}://127.0.0.1:${server.address().port}/`, asked, close: () => { for (const line of lines) line.destroy(); server.close(); } };
}

// A new profile for every call: the first page of it is a first visit, the next one a repeat visit.
export async function visit({ width = 1280, height = 720 } = {}) {
  const context = await chromium.launchPersistentContext('', { viewport: { width, height }, headless: true, ignoreHTTPSErrors: true,
    args: [...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : []), '--enable-gpu', '--mute-audio', '--disk-cache-size=1000000000',
      // not by a route: with one Playwright turns the browser's cache off
      '--host-resolver-rules=MAP *.open-meteo.com 127.0.0.1:9'] });
  return context;
}

export const QUERY = 'debug&autostart&intro=0&q=balanced&live=0&simSeed=3&hour=12&weather=clear&mode=custom';
