// Real HTTP server for the network-failure checks: Playwright's route.fulfill cannot trickle a body, drop a
// connection halfway or be cached. Serves the checkout (or a packed build with `root`), and asks `fault(path, n)`
// (n = how many times this path was asked for, from 1) what to do with every request:
//   undefined            serve it
//   { status }           answer with this status and no usable body
//   { drop: true }       close the connection before any answer
//   { cut: true }        send half the body, then close the connection
//   { corrupt: true }    200 with a damaged body
//   { html: true }       200 with a web page instead of the file (a captive portal)
//   { stall: ms }        answer after ms
// `rate` (bytes per second, shared by every connection) can be changed while the game runs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.woff2': 'font/woff2' };

export async function faultServer({ root = ROOT, sourceRoot = root, fault = () => {}, rate = Infinity } = {}) {
  const state = { fault, rate, hits: new Map(), log: [], offline: false };
  let free = 0;   // when the shared link is next idle
  const send = async (res, body) => {
    for (let at = 0; at < body.length && !res.destroyed;) {
      const piece = state.rate === Infinity ? body.subarray(at) : body.subarray(at, at + 8192);
      if (state.rate !== Infinity) {
        const now = performance.now();
        free = Math.max(free, now) + piece.length / state.rate * 1000;
        await new Promise((resolve) => setTimeout(resolve, free - now));
        if (state.offline) { res.destroy(); return; }
      }
      res.write(piece); at += piece.length;
    }
  };
  const server = http.createServer(async (req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1);
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    const n = (state.hits.get(rel) || 0) + 1; state.hits.set(rel, n);
    if (state.offline) return req.socket.destroy();
    const what = state.fault(rel, n) || {};
    state.log.push([rel, n, Object.keys(what)[0] || 'ok']);
    if (what.stall) await new Promise((resolve) => setTimeout(resolve, what.stall));
    if (what.drop) return req.socket.destroy();
    if (what.status) return res.writeHead(what.status, { 'Cache-Control': 'no-store' }).end('unavailable');
    const base = rel.startsWith('src/') ? sourceRoot : root, file = path.resolve(base, rel);
    if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    let body = fs.readFileSync(file);
    if (what.html) body = Buffer.from('<!doctype html><title>Sign in</title>');
    if (what.corrupt) { body = Buffer.from(body); for (let i = Math.min(64, body.length >> 1); i < body.length; i += 7) body[i] ^= 0x5a; }
    res.writeHead(200, { 'Content-Type': what.html ? 'text/html' : TYPES[path.extname(file)] || 'application/octet-stream',
      'Content-Length': body.length, 'Cache-Control': state.cache || 'no-cache' });
    if (what.cut) { res.write(body.subarray(0, body.length >> 1)); setTimeout(() => res.destroy(), 30); return; }
    await send(res, body);
    res.end();
  });
  server.keepAliveTimeout = 2000;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.origin = `http://127.0.0.1:${server.address().port}/`;
  state.close = () => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); };
  return state;
}
