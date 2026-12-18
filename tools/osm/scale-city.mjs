// Run from the checkout with an unused output directory outside the repo.
// Only the temporary preview receives the candidate assets.
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../headless.mjs';
if (!process.argv[2]) throw Error('Pass a new preview directory');
const dest=path.resolve(process.argv[2]);
if (!path.relative(ROOT,dest).startsWith('..'+path.sep)) throw Error('Preview must be outside the repo');
fs.mkdirSync(dest);
const map=path.join(dest,'map'), site=path.join(dest,'site');
const run=(cwd,task,...args)=>execFileSync(process.execPath,['tools/osm/'+task+'.mjs',...args],{cwd,stdio:'inherit'});
run(ROOT,'measure-scale',path.join(dest,'source.json'));
run(ROOT,'scale-network',path.join(dest,'source.json'),path.join(dest,'projected.json'));
for (const task of ['bake-scale','scale-terrain','scale-buildings']) run(ROOT,task,map);
run(ROOT,'check-scale',map,'--preview-mask');
run(ROOT,'streetmesh','--city','--scale-dir',map);
run(ROOT,'preview-scale',map,site);
run(site,'tidy-city-buildings','--keep');
fs.unlinkSync(path.join(map,'city/frontage.bin.gz'));
run(ROOT,'check-scale',map,'--preview-mask');
run(site,'map-footprints','--map-only');
run(site,'measure-scale',path.join(dest,'rebuilt.json'));

// Exit 1 can mean clearance hits. Only use a complete report as repair
// input, then require an independent pass on the rebuilt candidate.
function sweep(name, streets, first=false) {
  const file=path.join(dest,name+'.jsonl');
  const result=spawnSync(process.execPath,['tools/road-sweep.mjs',file,...(streets?['--streets']:[])],
    {cwd:site,encoding:'utf8',maxBuffer:16*1024*1024});
  if (result.error) throw result.error;
  const stats=JSON.parse(result.stdout.trim().split('\n').at(-1));
  console.log(name,stats);
  if (!stats.samples || stats.unpublished || result.stderr.trim() ||
      fs.readFileSync(file,'utf8').trim().split('\n').length!==stats.tiles ||
      (result.status!==0 && !(first && result.status===1 && (stats.buildings||stats.blocked))))
    throw Error('Inspect '+file+' '+result.stderr);
  return file;
}
const initial=sweep('centre',false,true);
run(ROOT,'scale-corners',map,initial);
const lanes=sweep('clearance',true,true);
run(ROOT,'scale-corners',map,lanes);
const remaining=sweep('bumper-clearance',true,true);
const probes=path.join(dest,'bumper-points.jsonl');
run(site,'scale-envelope',remaining,probes);
run(ROOT,'scale-corners',map,probes);
fs.unlinkSync(path.join(map,'city/frontage.bin.gz'));
run(ROOT,'check-scale',map,'--preview-mask');
run(site,'map-footprints','--map-only');
sweep('centre-after',false);
sweep('clearance-after',true);
