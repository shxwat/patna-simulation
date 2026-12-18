// Expand a failed centre position into the three footprint probes along
// the actual street tangent. Keep the source report for the final re-test.
import fs from 'node:fs';
import {launch,openPage} from '../headless.mjs';
const [source,out]=process.argv.slice(2);
const blocked=fs.readFileSync(source,'utf8').trim().split('\n')
  .flatMap(line=>JSON.parse(line).hits).filter(h=>h[4]==='blocked');
const {browser,context}=await launch();
try {
  const {page}=await openPage(context,'?capture&loc=patna-junction&q=low');
  await page.waitForFunction(()=>window.__game?.world?.streets,null,{timeout:150000});
  const hits=await page.evaluate(points=>{
    const {world,car}=window.__game;
    const reach=(car.dims.L-car.dims.W)/2;
    return points.flatMap(([x,z,cls,name,,id])=>{
      const pts=world.streets[id].pts;
      let best=.08,dir;
      for(let i=1;i<pts.length;i++){
        const [a,b]=pts[i-1],dx=pts[i][0]-a,dz=pts[i][1]-b;
        const len=Math.hypot(dx,dz);
        if(!len) continue;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(len*len)));
        const d=Math.hypot(x-a-t*dx,z-b-t*dz);
        if(d<best){best=d;dir=[dx/len,dz/len];}
      }
      if(!dir) throw Error('Road changed since sweep '+id);
      return [-reach,0,reach].map(d=>[x+d*dir[0],z+d*dir[1],cls,name,'bumper',id,car.dims.W/2+.1]);
    });
  },blocked);
  fs.writeFileSync(out,JSON.stringify({hits})+'\n');
} finally {await browser.close();}
