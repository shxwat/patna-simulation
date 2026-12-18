// Remap longitudinal turn distances on the captured traffic graph.
// These samples measure the proposed corridors. Rebuild physical lane offsets
// from centre lines before using them for vehicle placement.
import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {north, east} from '../../src/locations/city-scale.js';
const source = JSON.parse(readFileSync(process.argv[2]));
const stations = [];
const routes = source.map(({name,points,len}) => {
  const mapped = points.map(([x,z,y]) => [north(x),east(z),y]);
  const distance = [0];
  for (let i=1; i<mapped.length; i++) {
    const [x,z] = mapped[i], [u,v] = mapped[i-1];
    distance.push(distance[i-1] + Math.hypot(x-u,z-v));
  }
  stations.push(s => {
    assert.ok(Number.isFinite(s) && s>=0 && s<=len, [name,s,len].join(' '));
    const i = Math.min(Math.floor(s/5), distance.length-2);
    const fraction = (s-i*5) / Math.min(5,len-i*5);
    return distance[i] + (distance[i+1]-distance[i])*fraction;
  });
  return {name,points:mapped,len:distance.at(-1)};
});
let count=0;
for (const [i,route] of routes.entries()) {
  route.turns = source[i].turns.map(([from,id,to]) => {
    count++;
    return [stations[i](from),id,stations[id](to)];
  });
  if (/^(Ganga Path (east|west)bound|Atal Path)$/.test(route.name) && source[i].len>4000)
    console.log(route.name,source[i].len,Math.round(route.len), (100*route.len/source[i].len).toFixed(1)+'%');
}
console.log(routes.length,'directed paths,',count,'turns');
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(routes), {flag:'wx'});
