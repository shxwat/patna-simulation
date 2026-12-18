import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {gzipSync,gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {north,east} from '../../src/locations/city-scale.js';
const src=fileURLToPath(new URL('../../assets/osm/',import.meta.url));
const out=path.resolve(process.argv[2]);
if(fs.existsSync(path.join(out,'land.json'))) throw Error('Terrain exists');
const read=name=>JSON.parse(fs.readFileSync(path.join(src,name+'.json')));
const save=(name,value)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value));
const land=read('land');
const {cell,x1,z0,w,h}=land;
// Keep the original grid phase so downtown heights are bit-identical.
function lookup(origin,step,n,project) {
  const first=Math.floor((project(origin)-origin)/step);
  const last=Math.ceil((project(origin+n*step)-origin)/step);
  const indices=[];
  let source=0;
  for(let i=first;i<last;i++) {
    while(source<n-1 && (project(origin+(source+1)*step)-origin)/step<=i+.5) source++;
    indices.push(source);
  }
  return {indices,start:origin+first*step,end:origin+last*step};
}
const rows=lookup(x1,-cell,h,north), cols=lookup(z0,cell,w,east);
const width=cols.indices.length,height=rows.indices.length;
function sample(data,stride) {
  const result=Buffer.alloc(width*height);
  let i=0;
  for(const r of rows.indices) for(const c of cols.indices) result[i++]=data[(w*r+c)*stride];
  return result;
}
const {data,info}=await sharp(path.join(src,'land.png')).raw().toBuffer({resolveWithObject:true});
await sharp(sample(data,info.channels),{raw:{width,height,channels:1}}).png().toFile(path.join(out,'land.png'));
const cover=gunzipSync(fs.readFileSync(path.join(src,'city/cover.bin.gz')));
fs.writeFileSync(path.join(out,'city/cover.bin.gz'),gzipSync(sample(cover,1)));
const bankAccess = {
  arms: [[-5847.5,12397.7,-5427.3,12543.6],[-5501.5,12519.4,-5632.1,12526.5]]
    .map(row => row.map((v,i) => Math.round((i%2 ? east : north)(v)*10)/10)),
  south: north(-5640),
};
save('land',{...land,bankAccess,x1:rows.start,x0:rows.end,z0:cols.start,z1:cols.end,w:width,h:height});
const water=read('waterways');
for(const [,,flat] of water.w) {
  let x=0,z=0,u=0,v=0;
  for(let i=0;i<flat.length;i+=2) {
    x+=flat[i];z+=flat[i+1];
    const a=Math.round(north(x/10)*10), b=Math.round(east(z/10)*10);
    flat[i]=a-u;flat[i+1]=b-v;
    u=a;v=b;
  }
}
save('waterways',water);
fs.mkdirSync(path.join(out,'chunks'));
save('chunks/index',{size:500,tiles:[]});
save('city/street-widths',{widths:{}});
