// Revisit a failed clearance report after a new bake. These are overhead
// views for inspection, separate from the continuous driving runs.
import {launch,openPage} from '../headless.mjs';
import fs from 'node:fs';
import path from 'node:path';
const [file,out]=process.argv.slice(2);
const points=fs.readFileSync(file,'utf8').trim().split('\n').flatMap(line=>JSON.parse(line).hits)
  .filter(h=>!['endStops','divider'].includes(h[4]));
fs.mkdirSync(out);
const {browser,context}=await launch({width:1000,height:600});
try {
  const {page,errors}=await openPage(context,'?capture&intro=0&loc=marine-drive&mode=custom&traffic=0&hour=14&q=balanced');
  await page.waitForFunction(()=>window.__step,null,{timeout:150000});
  for(const [i,point] of points.entries()){
    const {img,...details}=await page.evaluate(async ([x,z])=>{
      const g=window.__game,w=g.world,y=w.terrainAt(x,z);
      g.setSceneryFocus({x,z,y});
      g.camera.position.set(x+.5,y+32,z-2);
      g.camera.lookAt(x,y,z);
      const start=performance.now();
      for(let j=0;j<10||!w.streetTiles.readyAt(x,z);j++){
        if(performance.now()-start>25000) throw Error('Tile not ready at '+[x,z]);
        g.draw();
        await new Promise(requestAnimationFrame);
      }
      return {x,z,y,wet:w.waterDepth(x,z),building:!!w.containsBuilding(x,z,.3),
        img:g.renderer.domElement.toDataURL('image/jpeg',.91)};
    },point);
    console.log(JSON.stringify({i,point,...details}));
    fs.writeFileSync(path.join(out,String(i).padStart(4,'0')+'.jpg'),Buffer.from(img.split(',')[1],'base64'));
  }
  if(errors.length)throw Error(errors.slice(0,4).join('\n'));
} finally {await browser.close();}
