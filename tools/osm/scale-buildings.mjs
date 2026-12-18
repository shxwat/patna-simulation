// Retile complete buildings by their new centroid. Do not squash a house or
// drop duplicate-looking houses to hide blocks that still need redesign.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {north,east} from '../../src/locations/city-scale.js';
import {bakeClusters} from './district-clusters.mjs';

const base=fileURLToPath(new URL('../../assets/osm/',import.meta.url));
const out=path.resolve(process.argv[2],'city/buildings');
fs.mkdirSync(out);
const files=new Map(), groups=new Map();
const unpack = file=>JSON.parse(gunzipSync(fs.readFileSync(file)));
let info;
for(const dir of ['chunks','city/buildings']) {
  const root=path.join(base,dir);
  const source=JSON.parse(fs.readFileSync(path.join(root,'index.json')));
  for(const t of source.tiles) files.set(t.x+':'+t.z,t.buildings && path.join(root,t.buildings));
  if(dir==='city/buildings') info=unpack(path.join(root,source.city));
}
function pack(stem,bytes) {
  const data=gzipSync(bytes);
  const hash=createHash('sha256').update(data).digest('hex').slice(0,12);
  const file=stem+'_'+hash+'.gz';
  fs.writeFileSync(path.join(out,file),data);
  return file;
}
const bounds = [];
let centroids=0;
const occupied=new Set();
for(const file of files.values()) {
  if(!file) continue;
  for(const row of unpack(file)) {
    const xs=row.pts.map(p=>p[0]),zs=row.pts.map(p=>p[1]);
    const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
    const dx=north(x)-x,dz=east(z)-z;
    for(const p of row.pts) {p[0]+=dx;p[1]+=dz;}
    const a=Math.floor((x+dx)/500),b=Math.floor((z+dz)/500);
    const key=a+':'+b;
    if(!groups.has(key)) groups.set(key,{x:a,z:b,rows:[]});
    groups.get(key).rows.push(row);
    bounds.push(...[Math.min(...xs)+dx,Math.min(...zs)+dz,Math.max(...xs)+dx,Math.max(...zs)+dz,row.h]
      .map(v=>Math.round(v*10)),(a<<16)|(b&65535));
    const cell=Math.round(x+dx)+':'+Math.round(z+dz);
    if(occupied.has(cell)) centroids++;
    occupied.add(cell);
  }
}
for(const sign of info.signs) {
  for(const p of [sign,sign.p]) if(p) {p.x=north(p.x);p.z=east(p.z);}
}
for(const tank of info.tanks) {tank[0]=north(tank[0]);tank[2]=east(tank[2]);}
const tiles=[];
for(const {x,z,rows} of groups.values()) {
  tiles.push({x,z,buildings:pack('city_'+x+'_'+z,JSON.stringify(rows))});
}
const boxes=Buffer.from(Int32Array.from(bounds).buffer);
const manifest={tiles,city:pack('city',JSON.stringify(info)),overview:pack('overview',boxes)};
bakeClusters(manifest,boxes,out);
console.log({buildings:bounds.length/6,tiles:tiles.length,sharedMetreCells:centroids});
