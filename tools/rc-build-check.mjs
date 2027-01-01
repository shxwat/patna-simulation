// Checks a packed release directory without a browser: node tools/rc-build-check.mjs [dist]
// Build it with `node deploy/cloudflare/build.mjs stage --dry-run` (uploads nothing). Exits 1 on a broken reference,
// a file Pages would refuse, a development file that slipped in, or a wrong header, redirect or 404 page.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const dist = resolve(process.argv[2] || 'dist'), problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); };
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dist.length + 1));
const has = new Set(files), text = (file) => readFileSync(join(dist, file), 'utf8');
const release = files.map((f) => f.split('/')[0]).find((f) => /^play-[0-9a-f]{20}$/.test(f));
check(release && files.some((f) => /^play-\w+\/code-[0-9a-f]{20}\/main\.js$/.test(f)), 'no versioned release directory');

// Pages limits
check(files.length <= 20000, files.length + ' files (Pages allows 20,000)');
for (const file of files) check(statSync(join(dist, file)).size <= 25 * 1024 * 1024, file + ' is over 25 MiB');

// nothing but the game: no tools, docs, source art, secrets or maintenance page
for (const name of new Set(files.map((f) => f.split('/')[0]))) check([release, '404.html', 'CREDITS.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', '_headers', '_redirects',
  'apple-touch-icon.png', 'build.json', 'icon-192.png', 'icon-512.png', 'icon.svg', 'feedback.html', 'index.html', 'legal.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'og-image.jpg'].includes(name), 'unexpected ' + name);
for (const file of files) check(!/(^|\/)(node_modules|tools|deploy|maintenance|docs|\.[^/]+)(\/|$)|\.(blend|fbx|psd|py|mjs|ts|map|env|zip)$/i.test(file), 'development file ' + file);

// redirects stand in for the files kept in R2
const redirects = text('_redirects').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
const moved = new Set(redirects.map(([from]) => from.slice(1)));
for (const [from, to] of redirects) if (!to.startsWith('https://')) check(files.some((f) => f.startsWith(to.slice(1).replace(':splat', ''))), `redirect ${from} leads nowhere`);

// every static reference: page attributes and css urls, then each module's imports, workers and new URL() literals
let references = 0;
function refer(from, target) {
  target = target.split(/[?#]/)[0];
  if (!target || /^([a-z]+:|\/\/)/i.test(target) || /[${}*]/.test(target)) return;
  const full = target.startsWith('/') ? target.slice(1) || 'index.html' : join(dirname(from), target);
  references++;
  check(target.endsWith('/') ? files.some((f) => f.startsWith(full)) : has.has(full) || moved.has(full), `${from} refers to missing ${target}`);
}
const html = text('index.html');
// the title's film goes straight to the media host: a redirect through the mirror loses the page's name and is refused
const films = JSON.parse(html.match(/window\.__films=(\{.*?\});/)?.[1] ?? '{}');
for (const name of ['title', 'title-hevc', 'title-mobile']) check(redirects.some(([from, to]) => from.endsWith(`/ui/loading/${name}.mp4`) && to === films[name]), 'no address for the film ' + name);
for (const [, url] of html.matchAll(/(?:src|href|poster)="([^"]+)"/g)) refer('index.html', url);
for (const [, url] of html.matchAll(/url\("?([^")]+)"?\)/g)) refer('index.html', url);
for (const url of Object.values(JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports)) refer('index.html', url);
for (const icon of JSON.parse(text('manifest.webmanifest')).icons) refer('manifest.webmanifest', icon.src);
for (const file of files) if (/^play-\w+\/code-.*\.(js|css)$/.test(file)) {
  const source = text(file);
  if (file.endsWith('.css')) { for (const [, url] of source.matchAll(/url\(["']?([^"')]+)["']?\)/g)) refer(file, url); continue; }
  for (const [, url] of source.matchAll(/^\s*(?:import|export)\s*(?:[^'"`;()]*?\sfrom\s*)?['"](\.[^'"]+)['"]/gm)) refer(file, url);
  for (const [, url] of source.matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) refer(file, url);
  for (const [, url] of source.matchAll(/new URL\(\s*['"](\.[^'"]+)['"]\s*,\s*import\.meta\.url/g)) refer(file, url);
}
// district payloads named by the baked manifests
for (const file of files) if (/assets\/osm(-short)?\/(chunks|city\/buildings)\/index\.json$/.test(file))
  for (const tile of JSON.parse(text(file)).tiles) for (const key of ['file', 'buildings', 'low', 'high']) if (typeof tile[key] === 'string') refer(file, tile[key]);

// headers
const headers = text('_headers'), rule = (path) => headers.split('\n' + path + '\n')[1]?.split(/\n(?=\S)/)[0] ?? '';
check(rule(`/${release}/*`).includes('max-age=31536000, immutable'), 'release files are not cached for good');
for (const path of ['/', '/index.html', '/build.json', '/manifest.webmanifest']) check(rule(path).includes('no-cache'), path + ' must be revalidated');
check(rule('/*').includes('nosniff'), 'nosniff is missing');
for (const path of headers.match(/^\/play-\S*[^*\s]$/gm) || []) check(has.has(path.slice(1)), 'header rule for missing ' + path);
check(/not found/i.test(text('404.html')) && text('404.html').includes('href="/"'), '404 page has no way back');
check(JSON.parse(text('build.json')).target === 'stage', 'build stamp');

console.log(`${files.length} files, ${references} references, ${redirects.length} redirects`);
for (const problem of problems) console.log('FAIL ' + problem);
if (!problems.length) console.log('PASS packed release');
process.exit(problems.length ? 1 : 0);
