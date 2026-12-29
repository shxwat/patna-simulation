// A release build for startup measurements, made quickly: the asset packs of an earlier build are cloned and only the
// game's own modules are taken from this checkout.
//   node tools/benchmarks/startup-build.mjs <folder>                 a full build
//   node tools/benchmarks/startup-build.mjs <folder> <earlier>       assets of <earlier>, code of this checkout
//   node tools/benchmarks/startup-build.mjs <folder> <earlier> src/a.js src/b.js      only these modules are new
// Changes to assets, the packers or index.html need a full build.
import { buildGame } from '../../deploy/cloudflare/game.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [out, from] = process.argv.slice(2, 4).map((path) => resolve(path)), only = process.argv.slice(4).map((path) => relative(join(ROOT, 'src'), resolve(path)));
if (!out || existsSync(out)) throw Error('Name a folder that does not exist yet');
if (!from) {
  mkdirSync(out, { recursive: true });
  buildGame(ROOT, out);
} else {
  execFileSync('cp', process.platform === 'darwin' ? ['-cR', from, out] : ['-R', '--reflink=auto', from, out]);
  const play = join(out, readdirSync(out).find((name) => name.startsWith('play-')));
  const code = join(play, readdirSync(play).find((name) => name.startsWith('code-')));
  for (const file of readdirSync(join(ROOT, 'src'), { recursive: true }).filter((name) => name.endsWith('.js') && !name.endsWith('core/delivery.js') && (!only.length || only.includes(name)))) {
    const path = join(code, file), three = relative(dirname(path), join(play, 'lib/three.module.min.js')).replaceAll('\\', '/');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, readFileSync(join(ROOT, 'src', file), 'utf8')
      .replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])three\2/g, (_, word) => word + "'" + (three.startsWith('.') ? three : './' + three) + "'"));
  }
}
console.log(out);
