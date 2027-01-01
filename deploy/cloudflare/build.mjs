#!/usr/bin/env node
// Assemble the Cloudflare Pages output for one environment and push oversized files to R2.
//
//   node deploy/cloudflare/build.mjs <main|stage>        → dist/ = the playable game (index.html, src/, lib/, assets/ …)
//   MAINTENANCE=1 node deploy/cloudflare/build.mjs main  → dist/ = maintenance/ (the holding page)
//
// Pages refuses any file over 25 MiB. Such files (today there are none) are left out of
// dist/, uploaded to the R2 bucket under a content-hashed key, and the original path is redirected there
// with _redirects. Game code keeps using its relative URL. An object that is already in R2 is not
// uploaded again: the key changes only when the bytes change, so re-deploys cost no R2 writes.
//
// The loading films go the same way whatever their size. On the game's own connection a video gets what a hundred
// megabytes of models and streets leave over, and it stood still for most of the loading.
//
// --dry-run   build dist/ but upload nothing (prints what would be uploaded)
import { buildGame } from './game.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(ROOT, 'dist');
const HERE = join(ROOT, 'deploy', 'cloudflare');
const target = process.argv[2];
const dryRun = process.argv.includes('--dry-run');

const BUCKET = process.env.R2_BUCKET || 'patna-simulation-media';
const MEDIA_ORIGIN = process.env.R2_PUBLIC_ORIGIN || 'https://media.patnasimulation.site';
const PAGES_ORIGIN = { main: 'https://patna-simulation.pages.dev', stage: 'https://stage.patna-simulation.pages.dev' };
const PAGES_MAX = 25 * 1024 * 1024;
const LOADING_FILM = /assets\/ui\/loading\/title[^/]*\.mp4$/;
const MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json',
  '.gz': 'application/octet-stream', '.bin': 'application/octet-stream', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

if (target !== 'main' && target !== 'stage') {
  console.error('usage: node deploy/cloudflare/build.mjs <main|stage> [--dry-run]');
  process.exit(2);
}

function* walk(path) {
  if (statSync(path).isFile()) { yield path; return; }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    yield* walk(join(path, entry.name));
  }
}
const posix = (p) => p.split(sep).join('/');

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function inR2(key) {
  // A HEAD on the public custom domain: served from Cloudflare's cache after the first hit.
  const response = await fetch(`${MEDIA_ORIGIN}/${key}`, { method: 'HEAD' });
  return response.ok;
}

function upload(file, key) {
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  const args = ['--yes', 'wrangler@4', 'r2', 'object', 'put', `${BUCKET}/${key}`, '--file', file, '--remote',
    '--content-type', type, '--cache-control', 'public, max-age=31536000, immutable'];
  execFileSync('npx', args, { stdio: 'inherit', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } });
}

// Build stamp: lets the smoke test confirm which commit a URL is serving.
const commit = process.env.GITHUB_SHA || (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim(); } catch { return 'unknown'; }
})();

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

if (target === 'main' && process.env.MAINTENANCE === '1') {
  cpSync(join(ROOT, 'maintenance'), DIST, { recursive: true });
  // Google shows these two to everybody who signs in, whether the game is open or not
  for (const name of ['privacy.html', 'terms.html']) cpSync(join(ROOT, name), join(DIST, name));
  cpSync(join(HERE, 'maintenance.headers'), join(DIST, '_headers'));
  cpSync(join(HERE, 'maintenance.redirects'), join(DIST, '_redirects'));
} else {
  const redirects = [];
  let files = 0, bytes = 0;
  const { version, code } = buildGame(ROOT, DIST);
  // The same deployment under Pages' own name. In India the custom domain is often served from Europe, this one from Kolkata:
  // the page asks for its assets there when it answers (index.html).
  const page = join(DIST, 'index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('<script>', `<script>window.__assetHost='${PAGES_ORIGIN[target]}';window.__assetFolder='/${version}/assets/';window.__accounts=true;window.__build='${commit.slice(0, 7)}';</script>\n<script>`));
  const films = {};
  for (const file of walk(join(DIST,version))) {
    const rel = posix(relative(DIST, file));
    const size = statSync(file).size;
    if (size > PAGES_MAX || LOADING_FILM.test(rel)) {
      // Keep existing R2 keys across changes to unrelated game assets.
      const path = posix(relative(join(DIST,version),file));
      const ext = extname(path);
      const key = `${path.slice(0, -ext.length)}.${(await sha256(file)).slice(0, 16)}${ext}`;
      if (dryRun) console.log(`R2 would check ${key} (${(size / 1048576).toFixed(1)} MiB)`);
      else if (await inR2(key)) console.log(`R2 up to date  ${key}`);
      else { console.log(`R2 upload      ${key}`); upload(file, key); }
      redirects.push(`/${rel} ${MEDIA_ORIGIN}/${key} 302`);
      if (LOADING_FILM.test(rel)) films[path.split('/').pop().slice(0, -ext.length)] = `${MEDIA_ORIGIN}/${key}`;
      unlinkSync(file);
      continue;
    }
    files++; bytes += size;
  }
  // The title's film is asked for at its own address: over the two redirects the browser no longer says which site asks,
  // and the media host refuses it.
  writeFileSync(page, readFileSync(page, 'utf8').replace('<script>', `<link rel="preconnect" href="${MEDIA_ORIGIN}" crossorigin>\n<script>window.__films=${JSON.stringify(films)};</script>\n<script>`));
  // Preserve links from prior builds and tools using the source paths.
  redirects.push(`/assets/* /${version}/assets/:splat 302`, `/lib/* /${version}/lib/:splat 302`,
    `/src/* /${version}/${code}/:splat 302`);
  writeFileSync(join(DIST, '_redirects'), `# Generated by deploy/cloudflare/build.mjs: films and files over Pages' 25 MiB limit live in R2.\n${redirects.join('\n')}\n`);
  // A real 404 for missing files (without it Pages answers every unknown path with index.html and a 200).
  cpSync(join(HERE, '404.html'), join(DIST, '404.html'));
  console.log(`dist: ${files} files, ${(bytes / 1048576).toFixed(1)} MiB, ${redirects.length} redirects`);
}

writeFileSync(join(DIST, 'build.json'), JSON.stringify({ target, commit, builtAt: new Date().toISOString() }) + '\n');
console.log(readFileSync(join(DIST, 'build.json'), 'utf8').trim());
