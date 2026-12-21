// Follow only the entry point's static imports. Parse without executing any
// browser code. Lazy missions, streamed locations and workers stay lazy.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SourceTextModule } from 'node:vm';

const root = pathToFileURL(process.argv[2] + '/');
const html = readFileSync(new URL('index.html', root), 'utf8');
const {imports} = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
const aliases = new Map(Object.entries(imports).map(([key, path]) =>
  [key.startsWith('.') ? new URL(key, root).href : key, new URL(path, root).href]));
const main = html.match(/<script type="module" src="([^"]+\/main\.js[^"]*)"/)[1];
const queue = new Set([new URL(main,root).href]);
for (const href of queue) {
  if (!href.startsWith(root.href)) throw Error('Non-local startup module ' + href);
  const module = new SourceTextModule(readFileSync(new URL(href), 'utf8'));
  const deps = module.moduleRequests?.map(r=>r.specifier) ?? module.dependencySpecifiers;
  for (const spec of deps) {
    const key = spec.startsWith('.') ? new URL(spec,href).href : spec;
    queue.add(aliases.get(key) ?? key);
  }
}
for (const href of queue) console.log('<link rel="modulepreload" href="./' + href.slice(root.href.length) + '">');
