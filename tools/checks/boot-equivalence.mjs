// Compare the optimized paths with the original calculations on the actual
// loaded vehicle parts and street queries, including wheel attributes and UVs.
import assert from 'node:assert/strict';
import { launch, openPage } from '../headless.mjs';

function transform(file, source) {
  if (file === 'src/core/weld-vehicle.js') {
    return source.replace('export function weldVehicle(', 'function optimized(') + `
      export function weldVehicle(input) {
        if (!input || input.index) return optimized(input);
        const ref = mergeVertices(input, 1e-5);
        const expected = ref.attributes.position.count < input.attributes.position.count * .9 ? ref : input.clone();
        const result = optimized(input);
        const equal = (a,b) => a === b || (a && b && a.array.constructor === b.array.constructor &&
          a.array.length === b.array.length && a.array.every((n,i) => Object.is(n,b.array[i])));
        if (!equal(expected.index,result.index)) throw Error('Traffic index changed');
        for (const [key,a] of Object.entries(expected.attributes)) {
          if (!equal(a,result.attributes[key])) throw Error('Traffic attribute changed: '+key);
        }
        window.checkedParts = (window.checkedParts || 0) + 1;
        return result;
      }`;
  }
  if (file === 'src/realmap/boring-road.js') {
    return source.replace('return nearby;', `
      nearby.all = streets.filter(s => !(s.br || (s.cls ?? 9) > 3 || ROAD.test(s.name || '')))
        .flatMap(s => s.pts.slice(1).map(([bx,bz],i)=>({ax:s.pts[i][0],az:s.pts[i][1],bx,bz})));
      return nearby;`).replace('return best;', `
      if (crossings.all) {
        if (best !== crossDistance(crossings.all,x,z)) throw Error('Junction distance changed');
        window.checkedCrossings = (window.checkedCrossings || 0) + 1;
      }
      return best;`);
  }
  return source;
}

const {browser,context} = await launch();
try {
  const {page,errors} = await openPage(context,'?debug&autostart&live=0&loc=marine-drive&q=balanced&simSeed=77&traffic=48',{transform});
  await page.waitForFunction(()=> window.__boot?.ready || document.querySelector('#fatal')?.offsetWidth,null,{timeout:120000});
  assert.deepEqual(errors,[]);
  const result = await page.evaluate(()=>({parts:window.checkedParts,distances:window.checkedCrossings,ready:__boot.ready}));
  assert.ok(result.ready && result.parts>0 && result.distances>0,JSON.stringify(result));
  console.log('PASS traffic vertices, indices and Boring Road crossings',result);
} finally {
  await browser.close();
}
