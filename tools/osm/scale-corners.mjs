import {bakeClusters} from './district-clusters.mjs';
// Follow up the raster cleanup with exact clearance at failed sweep samples.
// Only cut small corners. Never discard a footprint or split one in two.
import fs from 'node:fs';
import Clipper from 'clipper-lib';
import path from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {areaOf,boxOf,clipHalfPlane,inside,selfIntersects} from './city-geometry.js';
const dir=fs.realpathSync(process.argv[2]);
const land=JSON.parse(fs.readFileSync(path.join(dir,'land.json')));
if (!land.bankAccess) throw Error('Expected a scaled preview');
const hits=process.argv.slice(3).flatMap(file=>fs.readFileSync(file,'utf8').trim().split('\n'))
  .flatMap(line=>JSON.parse(line).hits).filter(h=>['building','blocked','solid','bumper'].includes(h[4]));
const root=path.join(dir,'city/buildings');
const index=path.join(root,'index.json');
const manifest=JSON.parse(fs.readFileSync(index));
let trimmed=0;
for(const tile of manifest.tiles) {
  if (!tile.buildings || !hits.length) continue;
  const rows=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,tile.buildings))));
  let dirty=false;
  for(const row of rows) {
    const [a,b,c,d]=boxOf(row.pts);
    const original=areaOf(row.pts);
    for(const [x,z,,,kind,,extent] of hits) {
      const radius=extent ? extent+.08 : (kind==='blocked'?1.35:.55);
      if(x<a-radius||x>c+radius||z<b-radius||z>d+radius) continue;
      if(!inside(row.pts,x,z) && !row.pts.some(([u,v],i)=>{
        const [p,q]=row.pts[(i+1)%row.pts.length], dx=p-u,dz=q-v;
        const t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1)));
        return Math.hypot(x-u-t*dx,z-v-t*dz)<radius;
      })) continue;
      let best=null,area=original*(extent ? .70 : .85);
      for(let i=0;i<72;i++) {
        const nx=Math.cos(i*Math.PI/36),nz=Math.sin(i*Math.PI/36);
        const cut=clipHalfPlane(row.pts,x+(radius+.3)*nx,z+(radius+.3)*nz,nx,nz);
        if(cut.length<3 || areaOf(cut)<=area || selfIntersects(cut)) continue;
        area=areaOf(cut);best=cut;
      }
      // For concave outlines a straight cut can remove an entire wing.
      // A recessed facade is valid only if it leaves a single simple ring.
      if(!best && extent) {
        const rect=radius+.1;
        const polygon=pts=>pts.map(([u,v])=>({X:Math.round(u*100),Y:Math.round(v*100)}));
        const clipper=new Clipper.Clipper(),result=[];
        clipper.AddPath(polygon(row.pts),Clipper.PolyType.ptSubject,true);
        clipper.AddPath(polygon([[x-rect,z-rect],[x+rect,z-rect],[x+rect,z+rect],[x-rect,z+rect]]),Clipper.PolyType.ptClip,true);
        clipper.Execute(Clipper.ClipType.ctDifference,result);
        if(result.length===1) {
          const pts=result[0].map(p=>[p.X/100,p.Y/100]);
          if(areaOf(pts)>area && areaOf(pts)<areaOf(row.pts)-.01 && !selfIntersects(pts)) best=pts;
        }
      }
      if(!best) continue;
      row.pts=best;
      trimmed++;dirty=true;
    }
  }
  if(!dirty) continue;
  const data=gzipSync(JSON.stringify(rows));
  const hash=createHash('sha256').update(data).digest('hex').slice(0,12);
  tile.buildings='city_'+tile.x+'_'+tile.z+'_'+hash+'.gz';
  fs.writeFileSync(path.join(root,tile.buildings),data);
}
if(trimmed){
  fs.writeFileSync(index+'.tmp',JSON.stringify(manifest));
  fs.renameSync(index+'.tmp',index);
}
console.log({hits:hits.length,trimmed});

// An adjacent unloaded district still uses rectangles. Pull back the
// overhanging face where one crosses the tile boundary into a tested lane.
// Preserve the record, its district, vertical profile and cluster membership.
const probes=hits.filter(h=>h[4]==='bumper');
if(probes.length) {
  const bytes=gunzipSync(fs.readFileSync(path.join(root,manifest.overview)));
  let changed=0;
  for(let i=0;i<bytes.length;i+=24) {
    const key=bytes.readInt32LE(i+20);
    const a=bytes.readInt32LE(i)/10,b=bytes.readInt32LE(i+4)/10;
    const c=bytes.readInt32LE(i+8)/10,d=bytes.readInt32LE(i+12)/10;
    for(const [x,z,,,,,radius] of probes) {
      if(x<a-2||x>c+2||z<b-2||z>d+2) continue;
      if(key===((Math.floor(x/500)<<16)|(Math.floor(z/500)&65535))) continue;
      const gap=radius+.17;
      const faces=[a-x,b-z,x-c,z-d];
      const distance=Math.max(...faces);
      if(distance<=0||distance>=gap) continue;
      const side=faces.indexOf(distance);
      const width=side%2?d-b:c-a;
      if(width-gap+distance<.4) continue;
      const edge=(side%2?z:x)+(side<2?gap:-gap);
      bytes.writeInt32LE(Math.round(edge*10),i+side*4);
      changed++;
      break;
    }
  }
  if(changed) {
    const data=gzipSync(bytes);
    manifest.overview='overview_'+createHash('sha256').update(data).digest('hex').slice(0,12)+'.gz';
    fs.writeFileSync(path.join(root,manifest.overview),data);
    bakeClusters(manifest,bytes,root);
  }
  console.log({changed});
}
