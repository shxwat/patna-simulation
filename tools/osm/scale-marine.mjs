import {Carriageway, RoadIndex, CW_IN} from '../../src/realmap/data.js';
import {north, east} from '../../src/locations/city-scale.js';

// Remapping the two carriageways independently would narrow their median.
// Push apart along the local normals, blending corrections over adjacent
// samples. Never pull a diverging carriageway closer to the other one.
export function marinePair(road) {
  const rows = [road.eb,road.wb].map(({x,z,b}) => ({x:x.map(north),z:z.map(east),b}));
  const audit = [];
  for (let pass=0; pass<=12; pass++) {
    const lanes = rows.map((r,i)=>new Carriageway(r,i));
    const index = new RoadIndex(lanes);
    const corrections = lanes.map((lane,i)=>{
      const other = lanes[1-i];
      lane.pair(other,index);
      return lane.x.map((x,j)=>{
        const z = lane.z[j];
        const k = index.nearestOn(other,x,z);
        let d = Infinity;
        for(let h=Math.max(0,k-2);h<=Math.min(other.n-2,k+1);h++) {
          const dx=other.x[h+1]-other.x[h], dz=other.z[h+1]-other.z[h];
          const u=x-other.x[h], v=z-other.z[h];
          const t=Math.max(0, Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz||1)));
          d=Math.min(d,Math.hypot(u-t*dx,v-t*dz));
        }
        return -CW_IN + .45 - d/2;
      });
    });
    const worst = Math.max(...corrections[0],...corrections[1]);
    audit.push({pass,minDivider: .9-2*worst,overlaps:corrections.reduce((n,a)=>n+a.filter(x=>x>.45).length,0)});
    if (worst < .12) {
      rows.forEach((r,i)=>{r.len=lanes[i].len;});
      return {eb:rows[0],wb:rows[1],audit,lanes};
    }
    for (const [i,r] of rows.entries()) {
      const lane=lanes[i];
      for(let j=0;j<lane.n;j++) {
        let sum=0,weight=0;
        for(let k=Math.max(0,j-9);k<=Math.min(lane.n-1,j+9);k++) {
          const w=10-Math.abs(k-j);
          weight+=w;
          sum+=w*Math.max(0,corrections[i][k]);
        }
        const shift=sum/weight;
        r.x[j]+=shift*lane.nx[j];
        r.z[j]+=shift*lane.nz[j];
      }
    }
  }
  throw Error(JSON.stringify(audit));
}

// Links and decks may share a node with a displaced main-line sample. Move
// all occurrences of that node together, preserving sub-sample chainage.
export function moveJoins(road, pair, groups) {
  const shifts=new Map();
  for(const link of road.links) for(const [i,type] of link.joins ?? []) {
    if(type!=='main') continue;
    const x=link.p[2*i], z=link.p[2*i+1];
    let best=Infinity;
    for(const name of ['eb','wb']) {
      const a=road[name], b=pair[name];
      for(let j=0;j<a.x.length-1;j++) {
        const dx=a.x[j+1]-a.x[j], dz=a.z[j+1]-a.z[j];
        const t=Math.max(0,Math.min(1,((x-a.x[j])*dx+(z-a.z[j])*dz)/(dx*dx+dz*dz||1)));
        const d=Math.hypot(x-a.x[j]-dx*t,z-a.z[j]-dz*t);
        if(d>=best) continue;
        best=d;
        shifts.set(link.nodes[i],[b.x[j]+t*(b.x[j+1]-b.x[j]),b.z[j]+t*(b.z[j+1]-b.z[j])]);
      }
    }
    if(best>3 || link.nodes[i]==null) throw Error('Invalid main road join '+link.id);
  }
  for(const group of groups) for(const row of group) {
    for(const [i,node] of (row.nodes??[]).entries()) {
      const pos=shifts.get(node);
      if(pos) [row.p[2*i],row.p[2*i+1]]=pos;
    }
  }
}
