import { SpatialGrid } from './city.js';
import { streetWidth } from './network.js';
import { barrierSpan, jerseyBarrierMeshes } from '../world/jersey-barrier.js';
import { DIVIDER } from './kurji-divider.js';
import { SPRAY_LOTS } from '../gameplay/spray-lots.js';
import { bedHalf, joinRuns, plantedMedians, underRamp } from './planted-median.js';

const ELEVATED=/flyover|bridge|underpass|atal path/i;

// Every piece of street on the ground, along its traffic, and where it is.
function streetPieces(world) {
  const index=new SpatialGrid(40), all=[];
  for(const road of world.streets){
    if(road.br)continue;
    const pts=road.ow===-1?road.pts.slice().reverse():road.pts, half=streetWidth(road)/2;
    for(let i=1;i<pts.length;i++){
      const [x,z]=pts[i-1],[u,v]=pts[i],len=Math.hypot(u-x,v-z);
      if(len<.1)continue;
      const seg={x,z,tx:(u-x)/len,tz:(v-z)/len,len,road,half,box:[Math.min(x,u),Math.min(z,v),Math.max(x,u),Math.max(z,v)]};
      index.addBox(...seg.box,seg); all.push(seg);
    }
  }
  return {index,all};
}

// Fit the separator between mapped pairs, rather than putting a wall on a
// two-way centreline. In left-hand traffic the median is on the driver's right.
// main(road) picks the roads, minGap..maxGap is the clear strip between the two carriageways. Calls run(points, segment)
// for every unbroken stretch, points being [x, y, z, gap] every 1.25 m or less.
export function medianRuns(world,{main,minGap,maxGap,pieces=streetPieces(world)},emit) {
  // the carriageways that can have a partner have an index of their own: most points find none in it and are done
  const {index,all}=pieces, pairs=new SpatialGrid(40), candidates=[];
  // the lists round a point one after the other: a segment met twice changes nothing below
  const lists=(grid,x,z,out)=>{
    const c=grid.cell; out.length=0;
    for(let i=Math.floor((x-26)/c);i<=Math.floor((x+26)/c);i++)for(let j=Math.floor((z-26)/c);j<=Math.floor((z+26)/c);j++){
      const a=grid.map.get(grid.k(i,j)); if(a)out.push(a);
    }
    return out;
  }, partners=[], nearby=[];
  for(const seg of all){
    const {road}=seg;
    if(!(road.ow && main(road) && !road.crossSection && !ELEVATED.test(road.name||'')))continue;
    pairs.addBox(...seg.box,seg);
    if(seg.tx>0 || (seg.tx===0 && seg.tz>0))candidates.push(seg);
  }
  function medianAt(s,t){
    const x=s.x+t*s.tx,z=s.z+t*s.tz;
    let best=Infinity, pair;
    for(const list of lists(pairs,x,z,partners))for(const b of list){
      if(b.road===s.road || b.road.cls!==s.road.cls || s.tx*b.tx+s.tz*b.tz>-.975)continue;
      if(s.road.name && b.road.name && s.road.name!==b.road.name)continue;
      const along=(x-b.x)*b.tx+(z-b.z)*b.tz;
      if(along<-.3 || along>b.len+.3)continue;
      const dx=b.x+b.tx*along-x,dz=b.z+b.tz*along-z;
      const distance=-s.tz*dx+s.tx*dz, gap=distance-s.half-b.half;
      if(distance>=best || gap>maxGap || gap<minGap || (distance<8.6 && gap<.8))continue;
      best=distance;pair=b;
    }
    if(!pair)return;
    const off=(best+s.half-pair.half)*.5;
    const px=x-s.tz*off,pz=z+s.tx*off, y=world.terrainAt(px,pz);
    // A car turns into a drive-in garage across the whole road: the median is cut there.
    if(SPRAY_LOTS.some(g=>{ const u=px-g.x,v=pz-g.z,c=Math.cos(g.yaw),n=Math.sin(g.yaw); return Math.abs(u*c-v*n)<6.5 && u*n+v*c>0 && u*n+v*c<20; }))return;
    // Bailey Road: cars turn round behind the end of the divider and need its first metres to straighten up.
    if(Math.hypot(px+1776,pz+3714.5)<6)return;
    // Leave junctions, ramps, marked cross streets and service accesses open.
    for(const list of lists(index,x,z,nearby))for(const b of list){
      if(b.road===s.road || b.road===pair.road)continue;
      const dx=px-b.x,dz=pz-b.z;
      const a=Math.max(0,Math.min(b.len,dx*b.tx+dz*b.tz));
      const buffer=Math.abs(b.tx*s.tx+b.tz*s.tz)<=.94?3:b.road.name && b.road.name===s.road.name?.38:1.1;   // a slip road beside it needs room for its cars
      if((dx-a*b.tx)**2+(dz-a*b.tz)**2<(b.half+buffer)**2)return;
    }
    if(world.trafficSurfaceAt(px,pz,y,.8)||world.containsBuilding?.(px,pz,.55)||
       world.overheadAt(px,pz)!=null||underRamp(world,px,y,pz)||world.landClassAt(px,pz)===1)return;
    return [px,y,pz,best-s.half-pair.half];
  }
  for(const s of candidates){
    const n=Math.ceil(s.len/1.25);
    let last=null,run=[];
    const finish=()=>{ if(run.length>=6)emit(run,s); run=[]; };
    for(let i=0;i<=n;i++){
      const p=medianAt(s,i*s.len/n);
      if(!p || (last && Math.hypot(p[0]-last[0],p[2]-last[2])>1.5))finish();
      if(p)run.push(p);
      last=p;
    }
    finish();
  }
}

// Boxes standing in a median, for collision and for keeping stalls, parked bikes and walkers off it.
class MedianWalls {
  constructor(world){ this.world=world; this.grid=new SpatialGrid(15); this.found=new Set(); }
  // four spans of a run share one box
  add(run,half,height,pad){
    for(let i=0;i<run.length-1;i+=4){
      const [ax,ay,az]=run[i],[bx,by,bz]=run[Math.min(i+4,run.length-1)];
      const wall=this.world.addOBB((ax+bx)/2,(az+bz)/2,half,Math.hypot(bx-ax,bz-az)*.5,Math.atan2(bx-ax,bz-az));
      wall.divider=true; wall.top=Math.max(ay,by)+height; wall.keepOut=pad;
      this.grid.addBox(wall.x-5,wall.z-5,wall.x+5,wall.z+5,wall);
    }
  }
  contains(x,z){
    this.found.clear();
    for(const o of this.grid.around(x,z,0,this.found)){
      const dx=x-o.x,dz=z-o.z;
      if(Math.abs(dx*o.c-dz*o.s)<o.keepOut && Math.abs(dx*o.s+dz*o.c)<o.hl+.55)return true;
    }
    return false;
  }
}

export function cityMedians(world,{low=false}={}) {
  const strips=[], barrierPlacements=[], walls=new MedianWalls(world), pieces=streetPieces(world);
  medianRuns(world,{pieces,main:road=>road.cls<=1,minGap:-.5,maxGap:4.5},(run,s)=>{
    // the Kurji - Digha road has its own low black and yellow block, with level stretches between (kurji-divider.js)
    if(world.underpass?.list.length && /^ashok rajpath$/i.test(s.road.name||'') && run[0][0]>2380 && run[0][0]<3080 &&
       run[0][2]<DIVIDER.zMax+10 && run[0][2]>DIVIDER.zMin)return;
    strips.push({name:s.road.name||'Arterial',points:run});
    walls.add(run,.31,.98,2.45);
    for(let i=0;i<run.length-1;i+=2){
      barrierSpan(barrierPlacements,run[i],run[Math.min(i+2,run.length-1)],.5);
    }
  });
  // The town's two-lane one-way pairs (Boring Road and its like) are parted by a planted bed.
  const beds=[], narrow=[];
  medianRuns(world,{pieces,main:road=>road.cls===2,minGap:1.7,maxGap:7},(run,s)=>beds.push({run,name:s.road.name||'Street'}));
  for(const {run,name} of joinRuns(world,beds)){
    strips.push({name,points:run,planted:true});
    walls.add(run,bedHalf(run),.46,bedHalf(run)+.75);
  }
  // Where the two carriageways leave no room for a bed the road still has its divider: the same thin wall of blocks.
  medianRuns(world,{pieces,main:road=>road.cls===2,minGap:-.8,maxGap:1.7},(run,s)=>{
    const free=run.map(p=>!walls.contains(p[0],p[2]));   // a bed was carried on through here
    for(let a=0;a<run.length;a++){
      if(!free[a])continue;
      let b=a; while(free[b+1])b++;
      const part=run.slice(a,b+1); a=b;
      if(part.length<6)continue;
      narrow.push(part); strips.push({name:s.road.name||'Street',points:part});
    }
  });
  for(const run of narrow){
    walls.add(run,.31,.98,1.2);
    for(let i=0;i<run.length-1;i+=2)barrierSpan(barrierPlacements,run[i],run[Math.min(i+2,run.length-1)],.5);
  }
  const planted=plantedMedians(world,beds.map(b=>b.run),{low});
  world.medianTrees=planted.trees;
  return {strips,contains:(x,z)=>walls.contains(x,z),meshes:[...jerseyBarrierMeshes(barrierPlacements,'whiteBlack'),...planted.meshes]};
}
