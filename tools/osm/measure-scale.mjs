// Read the actual directed paths after district joins, including lane offsets.
import {launch, openPage} from '../headless.mjs';
import {writeFileSync} from 'node:fs';
const {browser, context} = await launch({width: 960, height: 540});
try {
  const {page, errors} = await openPage(context, '?capture&intro=0&loc=marine-drive&mode=custom&simSeed=77&q=balanced');
  await page.waitForFunction(() => window.__step, null, {timeout: 180000});
  const paths = await page.evaluate(() => {
    const graph = __game.living.dispatch.nav;
    const roads = [...graph.index.keys()];
    const ids = new Map(roads.map((road, i) => [road, i]));
    return roads.map(road => {
      const points = [];
      for (let s = 0; s < road.len; s += 5) {
        const p = road.sample(s, {});
        points.push([p.x,p.z,p.y]);
      }
      const p = road.sample(road.len, {});
      points.push([p.x,p.z,p.y]);
      return {name:road.name,len:road.len,points,turns:graph.exits(road).map(e=>[e.from,ids.get(e.dest),e.to])};
    });
  });
  if (errors.length) throw Error(errors.join('\n'));
  console.log(paths.length,paths.filter(p=>p.name==='Atal Path').map(p=>p.len).slice(0,10));
  writeFileSync(process.argv[2], JSON.stringify(paths));
} finally {await browser.close();}
