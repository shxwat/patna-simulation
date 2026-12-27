// The modules the game starts with, found by following static imports. Parses without executing any browser code.
// Lazy missions, streamed locations and workers stay lazy.
//   preload.mjs <game>                 the entry point's modules, as modulepreload links
//   preload.mjs <game> <module> ...    JSON: the modules these lazy ones need on top of that
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SourceTextModule } from 'node:vm';

const [folder, ...lazy] = process.argv.slice(2);
const root = pathToFileURL(folder + '/');
const html = readFileSync(new URL('index.html', root), 'utf8');
const {imports} = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
const aliases = new Map(Object.entries(imports).map(([key, path]) =>
  [key.startsWith('.') ? new URL(key, root).href : key, new URL(path, root).href]));
const main = html.match(/<script type="module" src="([^"]+\/main\.js[^"]*)"/)[1];
function follow(queue) {
  for (const href of queue) {
    if (!href.startsWith(root.href)) throw Error('Non-local startup module ' + href);
    const module = new SourceTextModule(readFileSync(new URL(href), 'utf8'));
    const deps = module.moduleRequests?.map(r=>r.specifier) ?? module.dependencySpecifiers;
    for (const spec of deps) {
      const key = spec.startsWith('.') ? new URL(spec,href).href : spec;
      queue.add(aliases.get(key) ?? key);
    }
  }
  return [...queue];
}
const local = (href) => './' + href.slice(root.href.length), first = follow(new Set([new URL(main,root).href]));
if (!lazy.length) for (const href of first) console.log('<link rel="modulepreload" href="' + local(href) + '">');
else console.log(JSON.stringify(follow(new Set(lazy.map((path) => new URL(path, new URL(main,root)).href))).filter((href) => !first.includes(href)).map(local)));
