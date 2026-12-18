// Build separate candidate assets. Never overwrite a live district or mix
// coordinates from the source map with the new street tiles.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {north,east} from '../../src/locations/city-scale.js';
import {streetKey,ring,linkStreetKey} from '../../src/realmap/data.js';
import {cityStreetProfile} from '../../src/realmap/network.js';
import {marinePair,moveJoins} from './scale-marine.mjs';

const src = fileURLToPath(new URL('../../assets/osm/', import.meta.url));
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out);
fs.mkdirSync(path.join(out,'city'));
const read = name => JSON.parse(fs.readFileSync(path.join(src,name+'.json')));
const save = (name,value) => fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value));
const widths = read('city/street-widths').widths;
const keys = new Map();
function streets(rows) {
  for (const row of rows) {
    const [cls,br,flat,name,,profile] = row;
    const pts = ring(flat);
    const original = streetKey(flat);
    // Resolve widths and direction before changing the coordinate-based keys.
    const section = cityStreetProfile({cls,br,pts,name},widths,profile);
    if (section) row[5]=section;
    let x=0,z=0;
    for (const [i,[u,v]] of pts.entries()) {
      const a=Math.round(north(u)*10), b=Math.round(east(v)*10);
      flat[2*i]=a-x;
      flat[2*i+1]=b-z;
      x=a; z=b;
    }
    keys.set(original,streetKey(flat));
  }
}
function structures(rows) {
  for (const r of rows) {
    const key = linkStreetKey(r);
    if (key && keys.has(key)) r.streetKey=keys.get(key);
    r.p=r.p.map((v,i)=>i%2 ? east(v) : north(v));
  }
}
const base=read('streets'), extra=read('city/extra-streets'), additions=read('city/osm-additions');
const expansion=read('city/patna-streets');
Object.assign(base.s,read('city/street-replacements'));
for (const rows of [base.s,extra,additions.streets,expansion.streets]) streets(rows);
save('streets',base);
save('city/street-replacements',{});
save('city/extra-streets',extra);
save('city/patna-streets',expansion);
const road=read('road'), bridges=read('bridges'), city=read('city/bridges');
const groups=[road.links,bridges.bridges,bridges.jpRail.flat(),city.bridges,additions.bridges];
for (const rows of groups) structures(rows);
const {eb,wb,audit}=marinePair(road);
moveJoins(read('road'),{eb,wb},groups);
// The Digha loop now shares the flat carriageway for the full 7.3 m
// connector. Anchor its fork as well as its tip so the visible ramp and
// the tyre surface agree at the merge. Do not pin the elevated loop.
const fork=road.links.find(l=>l.id===1222478356);
if (fork?.nodes[0]===9896588120 && fork.nodes.length===2 && fork.joins[0]?.[1]==='main')
  fork.pins=[...(fork.pins??[]),[0,0]];
save('road',{...road,eb,wb});
save('bridges',bridges);
save('city/bridges',city);
const poi=read('poi'), local=read('city/localities');
for (const list of [poi.places,poi.pois,poi.ghats,local.places,local.pois,additions.pois]) {
  for (const p of list ?? []) {p.x=north(p.x);p.z=east(p.z);}
}
save('poi',poi);
save('city/localities',local);
save('city/osm-additions',additions);
save('city/grounds',read('city/grounds').map(([id,name,ring,...rest]) =>
  [id,name,ring.map(([x,z])=>[north(x),east(z)]),...rest]));
const routes=read('city/routes');
for(const p of Object.values(routes.nodes)) {p[0]=north(p[0]);p[1]=east(p[1]);}
save('city/routes',routes);
console.log({eb:eb.len,wb:wb.len,audit});
