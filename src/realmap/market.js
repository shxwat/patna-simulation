import { waveMaterial } from '../env/city-life.js';
import * as THREE from 'three';
import { box, cyl, merge, paint, rng } from '../core/geo.js';
import { cityFrame } from '../locations/geography.js';
import { pavedStreets, streetWidth } from './network.js';
import { boxesOverlap, circleOBB } from '../core/collision.js';

// Approximate Bari Path market frontage. Individual counters are procedural.
const centre = cityFrame.project(25.6150795, 85.1525939);
export const inBazaar = (x,z) => (x-centre.x)**2 + (z-centre.z)**2 < 190**2;

// Static props are placed before detailed districts arrive. Check the full
// footprint raster as well as skyline boxes, which omit some irregular corners.
export function frontageBlocked(world, x, z, pad) {
  if (world.containsBuilding?.(x, z, pad)) return true;
  const { frontage, land } = world.osm;
  if (!frontage) return false;
  const width = land.w * 4, height = land.h * 4, size = land.cell / 4;
  const col = (z - land.z0) / size, row = (land.x1 - x) / size, r = pad / size;
  for (let i = Math.max(0, Math.floor(row-r)); i < height && i <= row+r; i++)
    for (let j = Math.max(0, Math.floor(col-r)); j < width && j <= col+r; j++) {
      const k = i * width + j;
      if (frontage[k >>> 3] & (1 << (k & 7))) return true;
    }
  return false;
}

// The same for a stall or a parked bike, which also keep clear of the electric poles that stand on the footpath.
export const spotBlocked = (world, x, z, pad) => frontageBlocked(world, x, z, pad) || !!world.houses?.poleNear?.(x, z, pad) || taken(x, z, pad);

// Places no list knows of when the stalls are laid out, x, z, radius: the footpath that runs down to the deck of the
// southern Kurji nala bridge (BURIED in street-surface.js), and what boring-road.js stands on the footpath of Boring
// Road once its models have arrived: the police booths, the hoardings on one post and the lit signs.
const TAKEN = [[2362, -3446, 9],
  ...[[24.4, -3103.5], [-65.5, -2999.6], [-177.1, -2866.2], [-284.9, -2737.2], [-404.9, -2600.1], [-485.1, -2503.1], [-574.2, -2398.8], [-654.4, -2307.2],
    [-759.4, -2183.6], [-1015.3, -1915], [-1165.1, -1745.9]].map(([x, z]) => [x, z, 1.1]),
  ...[[63.6, -3148.7], [-224.2, -2809.3], [-372.4, -2635.8], [-519.2, -2461.6], [-669, -2289.8], [-893.2, -2063.7], [-1038.7, -1887.9]].map(([x, z]) => [x, z, .4]),
  ...[[20.6, -3099.6], [-126.8, -2926.1], [-423.5, -2579.5], [-470.7, -2520], [-718.9, -2232.8], [-767.5, -2174.3], [-940.8, -2004.2], [-1136.7, -1772.5]].map(([x, z]) => [x, z, .15])];
const taken = (x, z, pad) => TAKEN.some(([tx, tz, r]) => Math.hypot(x - tx, z - tz) < r + pad);

// How far the drawn paving stands above the bare ground at (x, z). The street tile knows exactly; until it has arrived
// the mapped widths say it, and are wrong at about one place in a hundred.
export function pavingLift(world, x, z) {
  if (world.maidanTrail?.(x, z)) return world.groundAt(x, z) - world.terrainAt(x, z);
  const tiles = world.streetTiles;
  if (tiles?.readyAt(x, z)) return tiles.liftAt(x, z) ?? 0;
  return pavedStreets(world)(x, z) ? .15 : 0;
}
// The same for something that stands on four feet, hw to each side and hl along yaw: null where a kerb runs under it.
export function levelLift(world, x, z, yaw, hw, hl) {
  const c = Math.cos(yaw), s = Math.sin(yaw), lift = pavingLift(world, x, z);
  for (const [u, v] of [[hw, hl], [hw, -hl], [-hw, hl], [-hw, -hl]]) if (Math.abs(pavingLift(world, x + u * c + v * s, z - u * s + v * c) - lift) > .02) return null;
  return lift;
}
// Whether a box on the ground runs into something solid that already stands there: a booth, a railing, a wall.
export function solidIn(world, x, z, yaw, hw, hl, y = world.terrainAt(x, z)) {
  const own = { x, z, hw, hl, c: Math.cos(yaw), s: Math.sin(yaw) };
  return !!world.walkerWalls?.(x, z).some((o) => !o.broken && !(y > o.top || y + 1.5 < o.bottom) && (o.footprint ? circleOBB(x, z, hw, o) : boxesOverlap(own, o)));
}
// Puts a cart or a counter level beside the road: a step aside, if a kerb would run under it. False: no room here.
export function standLevel(world, st) {
  const nx = st.dz * st.side, nz = -st.dx * st.side;
  for (const d of [0, .35, -.35, .7, -.7, 1.05, 1.4]) {
    const x = st.x + nx * d, z = st.z + nz * d, lift = levelLift(world, x, z, st.th, .62, 1.05);
    if (lift === null || solidIn(world, x, z, st.th, .62, 1.05)) continue;
    const y = world.terrainAt(x, z) + lift;
    if (d && (world.streetCls(x, z, 1.35) >= 0 || world.trafficSurfaceAt(x, z, y, .55) || spotBlocked(world, x, z, 1.35) || world.landClassAt(x, z) === 1)) continue;
    st.x = x; st.z = z; st.y = y;
    return true;
  }
  return false;
}

// Traffic lanes cut across corners and forecourts that no street polygon covers. Mark them in the same raster, so
// that no stall, parked bike or boundary wall is put where the cars drive.
export function reserveLanes(world) {
  const { frontage, land } = world.osm;
  if (!frontage) return;
  const marked = world.osm.frontage = frontage.slice();
  const width = land.w * 4, height = land.h * 4, size = land.cell / 4, r = 1.15 / size;
  for (const lane of [...world.baileyRoad?.routes ?? [], ...world.cityStreetActivity?.routes ?? []]) {
    let top = NaN, bottom, left, right;   // the squares marked last: a lane stays in the same ones for several samples
    for (let p = 0; p < lane.n; p += 2) {
      const x = lane.x[p], z = lane.z[p], col = (z - land.z0) / size, row = (land.x1 - x) / size;
      const i0 = Math.floor(row - r), i1 = Math.floor(row + r), j0 = Math.floor(col - r), j1 = Math.floor(col + r);
      if (i0 === top && i1 === bottom && j0 === left && j1 === right) continue;
      if (Math.abs(lane.y[p] - world.terrainAt(x, z)) > 2) continue;   // a deck above the ground
      top = i0; bottom = i1; left = j0; right = j1;
      for (let i = Math.max(0, i0); i < height && i <= i1; i++)
        for (let j = Math.max(0, j0); j < width && j <= j1; j++) {
          const k = i * width + j; marked[k >>> 3] |= 1 << (k & 7);
        }
    }
  }
}

export function marketSpawn(world) {
  let score=Infinity, pose=null;
  for (const road of world.streets) {
    if (road.br || road.cls>2) continue;
    for (let i=1;i<road.pts.length;i++) {
      const [x,z]=road.pts[i-1], [bx,bz]=road.pts[i];
      if (!inBazaar(x,z) && !inBazaar(bx,bz)) continue;
      const len=Math.hypot(bx-x,bz-z);
      if (len<26) continue;
      const dir=road.ow===-1?-1:1;
      const yaw=Math.atan2(dir*(bx-x),dir*(bz-z));
      const t=THREE.MathUtils.clamp(((centre.x-x)*(bx-x)+(centre.z-z)*(bz-z))/(len*len),10/len,1-10/len);
      const px=x+(bx-x)*t+1.6*Math.cos(yaw), pz=z+(bz-z)*t-1.6*Math.sin(yaw);
      const d=Math.hypot(px-centre.x,pz-centre.z), y=world.terrainAt(px,pz);
      if(d>=score || world.bounds(px,pz,1.2,false,px,y)) continue;
      score=d;
      pose={x:px,y:y+.05,z:pz,yaw};
    }
  }
  return pose;
}

export function marketRoads(world, frontages) {
  const roads = new Set(frontages);
  for (const road of world.streets) {
    if (road.br || road.cls > 4) continue;
    if (road.pts.some(([x,z]) => inBazaar(x,z)) ||
        /station road|nala road|bhootnath|khazanchi|market road|guru govind path|bari path|patliputra colony|kurji road/i.test(road.name || '')) roads.add(road);
  }
  return [...roads];
}

function counter(model, variant, low) {
  const parts = [], R = rng(213 + variant);
  const add = (g,c) => parts.push(paint(g,c));
  const cloth = [0x99313c,0xd78b29,0x306a86,0xa83365,0x3b8372,0xe6d8ae,0x494080];
  const pick = () => cloth[Math.floor(R()*cloth.length)];
  const steel = 0x595750;
  // Pleated hanging cloth with a scalloped hem and a contrasting woven border.
  const drape = (x, top, z, w, h, color) => {
    const folds = Math.max(3,Math.round(w*10)), n=folds*(low?3:6);
    const g = new THREE.PlaneGeometry(w,h,n,5);
    const pos=g.attributes.position;
    const base=new THREE.Color(color), gold=new THREE.Color(0xe8b761);
    for(let i=0;i<pos.count;i++){
      const u=(i%(n+1))/n, row=Math.floor(i/(n+1));
      const wave=Math.sin(u*folds*6.283), t=[0,.48,.85,.89,.955,1][row];
      pos.setXYZ(i,x+.025*wave*(.48+t),top-h*t+.019*wave*t,z+(u-.5)*w);
    }
    g.computeVertexNormals();
    const flat=paint(g,base), c=flat.attributes.color;
    for(let j=0;j<c.count;j++){
      const row=Math.floor(j/(n*6));
      if(row===2 || row===4)c.setXYZ(j,gold.r,gold.g,gold.b);
    }
    parts.push(flat);
  };
  // Local -X faces the street. The long dimension runs along the pavement.
  for (const x of [-.42,.42]) for (const z of [-.96,.96])
    add(box(.045,2.35,.045,x,1.175,z),steel);   // from the ground up
  add(box(1.12,.09,2.12,0,.78,0),0x62472d);
  const skirt=pick();
  add(box(1.04,.61,2.1,0,.46,0),skirt);
  drape(-.57,.79,0,2.1,.69,skirt);
  add(box(1.13,.04,2.12,0,.21,0),0xe2c694);
  const roof = pick();
  for (let i=0;i<8;i++) {
    const z = (i-3.5)*.3, c = i%2 ? roof : 0xe1d2aa;
    add(box(1.53,.04,.302).rotateZ(.14).translate(0,2.34,z),c);
    add(box(.03,.19,.302,-.74,2.14,z),c);
  }
  if (model==='books') {
    // Paper edges, offset covers and upright exam guides on the rear shelf.
    for (let j=0;j<2;j++) {
      const y=.85+j*.48;
      add(box(.32,.038,2.04,.34,y,0),steel);
      for (let i=0;i<21;i++) {
        const h=.27+.15*R(), z=(i-10)*.094;
        add(box(.25,h,.087,.32,y+.02+h/2,z),pick());
        if (!low) add(box(.01,.034,.073,.19,y+h-.06,z),0xeedbad);
      }
    }
    for(let i=0;i<5;i++)for(let j=0,n=2+Math.floor(R()*4);j<n;j++){
      const z=(i-2)*.38,y=.85+j*.058;
      add(box(.45,.05,.31,-.24,y,z),0xf5eacc);
      add(box(.46,.009,.32,-.24,y+.027,z),pick());
    }
  } else if(model==='bags'){
    // School bags and duffels, stuffed with paper so they stand: a rounded body, a front pocket, straps and a loop.
    const n=new THREE.Vector3();
    const stuffed=(w,h,d,x,y,z,color)=>{
      const g=new THREE.BoxGeometry(2,2,2,low?3:5,low?4:6,low?3:5), p=g.attributes.position;
      for(let i=0;i<p.count;i++){
        const a=p.getX(i),b=p.getY(i),c=p.getZ(i);
        const l=Math.pow(Math.abs(a)**5+Math.abs(b)**5+Math.abs(c)**5,.2), sag=1+.07*(1-b);
        p.setXYZ(i,x+a/l*w/2*sag,y+b/l*h/2,z+c/l*d/2*sag);
        // the rounded body's own normal: the box faces would leave hard seams
        n.set((a/l)**3/w,(b/l)**3/h,(c/l)**3/d).normalize(); g.attributes.normal.setXYZ(i,n.x,n.y,n.z);
      }
      add(g,color);
    };
    for(let i=0;i<5;i++){
      const z=(i-2)*.41, h=.37+.1*R(), color=pick(), dark=new THREE.Color(color).multiplyScalar(.45);
      stuffed(.24,h,.33,-.2,.825+h/2,z,color);
      stuffed(.1,h*.42,.25,-.33,.835+h*.25,z,dark);
      add(box(.012,.016,.21,-.322,.825+h*.72,z),0xc9b98a);
      if(!low) add(new THREE.TorusGeometry(.045,.011,4,8,Math.PI).rotateY(Math.PI/2).translate(-.17,.82+h,z),0x2f2c28);
      if(i%2===0) stuffed(.27,.26,.52,.27,.955,z*.9,pick());
    }
    for(const z of [-.8,.8]){   // two hang from the rail, away from the bulb
      const h=.36+.08*R(), color=pick();
      stuffed(.17,h,.28,.42,2.02-h/2,z,color);
      stuffed(.08,h*.4,.2,.33,1.97-h*.72,z,new THREE.Color(color).multiplyScalar(.45));
      if(!low) add(box(.012,.2,.02,.42,2.1,z),0x2f2c28);
    }
  } else if (model==='cloth') {
    for (let i=0;i<7;i++) {
      const z = (i-3)*.27, h = .65 + R()*.49;
      drape(.35,2.2,z,.26,h,pick());
    }
    for (let i=0;i<5;i++) for (let j=0,n=3+Math.floor(R()*5);j<n;j++) {
      const z=(i-2)*.395+(R()-.5)*.035, y=.852+j*.058;
      add(box(.64,.055,.39,-.19,y,z,(R()-.5)*.09),pick());
      if (!low) add(box(.012,.043,.022,-.514,y,z+.12),0xf1cb79);
    }
  } else {
    // Cane baskets of one crop each: [colour, second colour, length, width, how many]
    const crops=[[0xc4301f,0xd2542a,.92,1,17],[0xb08a55,0x9a7444,1.3,.84,19],[0xe08a1e,0xd4731a,.96,1,16],[0x8c3a52,0x6f2a44,.95,1.02,18],[0x7f9f3a,0x93ab4c,1.05,.98,17],[0x4e2348,0x3a1a3a,1.45,.8,17]];
    const tone=new THREE.Color(), other=new THREE.Color();
    for (let i=0;i<4;i++) {
      const z = (i-1.5)*.5;
      add(cyl(.215,.185,.075,18,-.18,.862,z),0x8a6234);
      add(cyl(.25,.215,.075,18,-.18,.937,z),0xa87b42);
      add(new THREE.TorusGeometry(.248,.014,5,18).rotateX(Math.PI/2).translate(-.18,.975,z),0x7c5428);
      const [hue,ripe,long,wide,full]=crops[(i+variant*2)%crops.length];
      for (let j=0,n=low?9:full;j<n;j++) {
        const r=.185*Math.sqrt(j/n), a=j*2.4, s=.062*(.9+.2*R());
        const g=low?new THREE.IcosahedronGeometry(1,1):new THREE.SphereGeometry(1,9,6), p=g.attributes.position.array;
        g.attributes.normal.array.set(p);   // rounded: the unit ball's own normals, with no flat faces
        g.scale(s*wide,s*wide*.94,s*long).rotateZ((R()-.5)*.8).rotateY(R()*6.283).translate(-.18+r*Math.cos(a),1.055-r*.52,z+r*Math.sin(a));
        add(g,tone.set(hue).lerp(other.set(ripe),R()).multiplyScalar(.86+.28*R()).getHex());
      }
    }
    for (let i=0;i<3;i++) {   // slatted crates behind
      const y=.83+i*.155;
      add(box(.3,.13,.52,.27,y+.07,.5),0x241d15);
      for (const h of [.025,.07,.115]) add(box(.33,.034,.55,.27,y+h,.5),0x9a7a4e);
    }
  }
  return merge(parts);
}

export function installMarket(scene,W,spots,quality) {
  const R = rng(801);
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84});
  W.marketStalls = [];
  W.osm.poi.places.push({ ...centre, n:'Hathwa Market', k:'marketplace' });
  for (const model of ['cloth','produce','books','bags']) for (let v=0;v<3;v++) {
    const group = spots.filter(st => st.model === model && st.variant === v);
    if (!group.length) continue;
    const mesh = new THREE.InstancedMesh(counter(model,v,quality.low),material,group.length);
    const m = new THREE.Matrix4();
    group.forEach((st,i) => {
      m.makeRotationY(st.th + (st.side < 0 ? Math.PI : 0));
      mesh.setMatrixAt(i,m.setPosition(st.x,st.y,st.z));
      mesh.setColorAt(i,new THREE.Color().setScalar(.75+.25*R()));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = !quality.low;
    mesh.name = 'Patna stall ' + model;
    scene.add(mesh);
    W.sceneryRow([mesh],group.map(st=>new THREE.Vector3(st.x,st.y+1,st.z)),quality.low?85:145);
    W.marketStalls.push(...group);
  }
  // one bulb on a wire under every canopy
  if (!W.marketStalls.length) return;
  const glass = new THREE.MeshStandardMaterial({ color:0xfff0d0, emissive:0xffc98a, emissiveIntensity:0, vertexColors:true });
  const bulbs = new THREE.InstancedMesh(paint(new THREE.SphereGeometry(.045,8,6).translate(-.2,1.93,0),0xffffff),glass,W.marketStalls.length);
  const o = new THREE.Object3D();
  W.marketStalls.forEach((st,i) => {
    o.position.set(st.x,st.y,st.z); o.rotation.y = st.th + (st.side < 0 ? Math.PI : 0); o.updateMatrix();
    bulbs.setMatrixAt(i,o.matrix);
    const p = new THREE.Vector3(-.2,1.93,0).applyMatrix4(o.matrix);
    W.lampPos.push(Object.assign([p.x,p.y,p.z,.3],{ stall:true }));
  });
  bulbs.name = 'Patna stall bulbs'; scene.add(bulbs);
  W.nightSet.push((n) => { glass.emissiveIntensity = n * 3; }); waveMaterial(glass, { thela:true });
  W.sceneryRow([bulbs],W.marketStalls.map(st=>new THREE.Vector3(st.x,st.y+1,st.z)),quality.low?85:145);
}

export function addTextiles(W,roads,spots,quality) {
  let count=0;
  for (const road of roads) for (let i=1;i<road.pts.length;i++) {
    const [ax,az]=road.pts[i-1], [bx,bz]=road.pts[i];
    if (!inBazaar(ax,az) && !inBazaar(bx,bz)) continue;
    const length=Math.hypot(bx-ax,bz-az), dx=(bx-ax)/length, dz=(bz-az)/length;
    for (let s=4;s<length-3;s+=quality.low?18:9) for (const side of [-1,1]) {
      const distance=streetWidth(road)/2+2.15;
      const x=ax+dx*s+dz*side*distance, z=az+dz*s-dx*side*distance;
      if (!inBazaar(x,z) || W.streetCls(x,z,1.45)>=0 || spotBlocked(W,x,z,1.35)
          || W.overheadAt(x,z)!=null || W.landClassAt(x,z)===1 ||
          spots.some(st=>(st.x-x)**2+(st.z-z)**2<4.5**2)) continue;
      const y=W.terrainAt(x,z);
      if (W.trafficSurfaceAt(x,z,y,.7) || W.bounds(x,z,.85,true,x,y)) continue;
      spots.push({ x,z,y,dx,dz,side,th:Math.atan2(dx,dz),
        kind:'street',model:'cloth',label:'TEXTILES',variant:count++%3 });
      if (count >= (quality.low?20:45)) return;
    }
  }
}
