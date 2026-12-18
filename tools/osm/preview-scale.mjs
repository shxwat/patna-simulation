// Stage the map in an empty local preview directory. Game files are links;
// no generated geometry is written into the normal checkout.
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../headless.mjs';
const [map,dir]=process.argv.slice(2).map(f=>path.resolve(f));
fs.mkdirSync(dir);
for(const sub of ['assets','tools','tools/osm']) fs.mkdirSync(path.join(dir,sub));
const link=f=>fs.symlinkSync(path.join(ROOT,f),path.join(dir,f));
for(const f of ['index.html','src','lib','tools/node_modules','tools/package.json','tools/osm/district-clusters.mjs']) link(f);
for(const f of fs.readdirSync(path.join(ROOT,'assets'))) if(f!=='osm') link('assets/'+f);
fs.symlinkSync(map,path.join(dir,'assets/osm'));
for (const f of ['tools/headless.mjs','tools/road-sweep.mjs','tools/osm/measure-scale.mjs','tools/osm/drive-scale.mjs','tools/osm/scale-envelope.mjs','tools/osm/scale-shots.mjs','tools/osm/map-footprints.mjs','tools/osm/frontage-mask.py','tools/osm/city-geometry.js','tools/osm/tidy-city-buildings.mjs'])
  fs.copyFileSync(path.join(ROOT,f),path.join(dir,f));
