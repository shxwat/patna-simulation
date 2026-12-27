// Only the playable deployment uses the release packer. Code changes keep the
// same asset namespace so a patch doesn't invalidate every model in the city.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function buildGame(root, dist) {
  const game = join(dist, 'game');
  execFileSync(process.execPath, ['tools/build-game.mjs', game], {cwd: root, stdio: 'inherit'});
  const code = readdirSync(game).find(name => /^code-[0-9a-f]{20}$/.test(name));
  if (!code) throw Error('Missing versioned game modules');
  const follow = (...lazy) => execFileSync(process.execPath,
    ['--experimental-vm-modules', '--no-warnings', join(root,'deploy/cloudflare/preload.mjs'), game, ...lazy], {encoding:'utf8'});
  const preload = follow();
  // main.js imports the city itself while it runs. The page names those modules by script: as links in the page they would
  // swell the header Pages makes of them (_headers).
  const city = follow('./locations/marine-drive/index.js', './locations/junction-district.js').trim();
  for (const item of readdirSync(game)) {
    if (![code, 'assets', 'lib'].includes(item)) renameSync(join(game,item), join(dist,item));
  }

  const hash = createHash('sha256');
  for (const folder of ['assets','lib']) {
    const dir = join(game,folder);
    for (const file of readdirSync(dir, {recursive:true, withFileTypes:true})
      .filter(f => f.isFile()).map(f => join(f.parentPath,f.name)).sort()) {
      hash.update(file.slice(game.length)).update('\0').update(createHash('sha256').update(readFileSync(file)).digest());
    }
  }
  const version = 'play-' + hash.digest('hex').slice(0,20);
  renameSync(game, join(dist,version));
  // Keep the manifest, anchors and icons relative to the document. Modules
  // already locate their workers and assets relative to import.meta.url.
  const index = join(dist,'index.html');
  const html = readFileSync(index,'utf8')
    .replace(/(<script type="importmap">.*?<\/script>)/, '$1\n' + preload)
    .replace('<script>', () => '<script>window.__cityModules=' + city + ';</script>\n<script>')
    .replaceAll('./'+code+'/', './'+version+'/'+code+'/')
    .replaceAll('./lib/', './'+version+'/lib/')
    .replaceAll('./assets/', './'+version+'/assets/');
  writeFileSync(index,html);
  const headers = readFileSync(join(root,'_headers'),'utf8')
    .replaceAll('/lib/', '/'+version+'/lib/')
    .replaceAll('/assets/', '/'+version+'/assets/');
  writeFileSync(join(dist,'_headers'),headers + '\n/'+version+'/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  return {version,code};
}
